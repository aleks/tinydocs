package store

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
)

// Serialize startup migrations across app and stdio processes. Preserve the old
// title/id order once, without changing document versions or revision history.
func migrateOrdering(db *sql.DB) error {
	ctx := context.Background()
	conn, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close() }()
	if _, err = conn.ExecContext(ctx, "BEGIN IMMEDIATE"); err != nil {
		return err
	}
	defer func() { _, _ = conn.ExecContext(ctx, "ROLLBACK") }()
	hasColumn := func(table, column string) (bool, error) {
		rows, e := conn.QueryContext(ctx, "PRAGMA table_info("+table+")")
		if e != nil {
			return false, e
		}
		defer func() { _ = rows.Close() }()
		found := false
		for rows.Next() {
			var cid, notnull, pk int
			var name, kind string
			var defaultValue any
			if e = rows.Scan(&cid, &name, &kind, &notnull, &defaultValue, &pk); e != nil {
				return false, e
			}
			if name == column {
				found = true
			}
		}
		return found, rows.Err()
	}
	has, err := hasColumn("projects", "tree_version")
	if err != nil {
		return err
	}
	if !has {
		if _, err = conn.ExecContext(ctx, "ALTER TABLE projects ADD COLUMN tree_version INTEGER NOT NULL DEFAULT 1"); err != nil {
			return err
		}
	}
	has, err = hasColumn("nodes", "position")
	if err != nil {
		return err
	}
	if !has {
		if _, err = conn.ExecContext(ctx, `ALTER TABLE nodes ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
WITH ranked AS (SELECT id,ROW_NUMBER() OVER (PARTITION BY project_id,parent_id ORDER BY title COLLATE NOCASE,id)-1 AS pos FROM nodes)
UPDATE nodes SET position=(SELECT pos FROM ranked WHERE ranked.id=nodes.id);`); err != nil {
			return err
		}
	}
	if _, err = conn.ExecContext(ctx, "CREATE INDEX IF NOT EXISTS nodes_order ON nodes(project_id,parent_id,position,id)"); err != nil {
		return err
	}
	_, err = conn.ExecContext(ctx, "COMMIT")
	return err
}

func sameParent(a, b *int64) bool {
	return (a == nil && b == nil) || (a != nil && b != nil && *a == *b)
}
func nextPosition(ctx context.Context, tx *sql.Tx, projectID int64, parentID *int64) (int64, error) {
	var position int64
	err := tx.QueryRowContext(ctx, "SELECT COALESCE(MAX(position),-1)+1 FROM nodes WHERE project_id=? AND parent_id IS ?", projectID, parentID).Scan(&position)
	return position, err
}
func bumpTree(ctx context.Context, tx *sql.Tx, projectID int64) error {
	_, err := tx.ExecContext(ctx, "UPDATE projects SET tree_version=tree_version+1 WHERE id=?", projectID)
	return err
}
func siblingIDs(ctx context.Context, tx *sql.Tx, projectID int64, parentID *int64) ([]int64, error) {
	rows, err := tx.QueryContext(ctx, "SELECT id FROM nodes WHERE project_id=? AND parent_id IS ? ORDER BY position,id", projectID, parentID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	ids := []int64{}
	for rows.Next() {
		var id int64
		if err = rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
func rankSiblings(ctx context.Context, tx *sql.Tx, ids []int64) error {
	for i, id := range ids {
		if _, err := tx.ExecContext(ctx, "UPDATE nodes SET position=? WHERE id=?", i, id); err != nil {
			return err
		}
	}
	return nil
}

type MoveNodeInput struct {
	ID          int64  `json:"id"`
	Version     int64  `json:"version"`
	TreeVersion int64  `json:"tree_version"`
	Placement   string `json:"placement" jsonschema:"before or after a target sibling; inside a target page/folder; root to append at project root"`
	TargetID    *int64 `json:"target_id,omitempty"`
}

func projectSnapshotTx(ctx context.Context, tx *sql.Tx, id int64) (ProjectWorkspace, error) {
	out := ProjectWorkspace{Nodes: []Node{}}
	if err := tx.QueryRowContext(ctx, "SELECT id,name,tree_version FROM projects WHERE id=?", id).Scan(&out.Project.ID, &out.Project.Name, &out.Project.TreeVersion); err != nil {
		return out, err
	}
	rows, err := tx.QueryContext(ctx, "SELECT "+nodeColumns+" FROM nodes WHERE project_id=? ORDER BY parent_id,position,id", id)
	if err != nil {
		return out, err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		n, e := scanNode(rows)
		if e != nil {
			return out, e
		}
		out.Nodes = append(out.Nodes, n)
	}
	return out, rows.Err()
}

// Relative placement is resolved in one snapshot. Ranking neighbours changes only
// metadata; the moved document gets one normal version/revision if it changes.
func (s *Store) MoveNode(ctx context.Context, in MoveNodeInput) (ProjectWorkspace, error) {
	if in.Version < 1 || in.TreeVersion < 1 || in.ID < 1 {
		return ProjectWorkspace{}, ErrInvalid
	}
	if in.TargetID != nil && *in.TargetID < 1 {
		return ProjectWorkspace{}, ErrInvalid
	}
	switch in.Placement {
	case "before", "after", "inside":
		if in.TargetID == nil {
			return ProjectWorkspace{}, ErrInvalid
		}
	case "root":
		if in.TargetID != nil {
			return ProjectWorkspace{}, ErrInvalid
		}
	default:
		return ProjectWorkspace{}, ErrInvalid
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return ProjectWorkspace{}, err
	}
	defer func() { _ = tx.Rollback() }()
	n, err := getNode(ctx, tx, in.ID)
	if err != nil {
		return ProjectWorkspace{}, err
	}
	if n.Version != in.Version {
		return ProjectWorkspace{}, ErrConflict
	}
	var treeVersion int64
	if err = tx.QueryRowContext(ctx, "SELECT tree_version FROM projects WHERE id=?", n.ProjectID).Scan(&treeVersion); err != nil {
		return ProjectWorkspace{}, err
	}
	if treeVersion != in.TreeVersion {
		return ProjectWorkspace{}, fmt.Errorf("%w: document tree changed; refresh before moving", ErrConflict)
	}
	var parentID *int64
	if in.TargetID != nil {
		target, e := getNode(ctx, tx, *in.TargetID)
		if e != nil {
			return ProjectWorkspace{}, e
		}
		if target.ID == n.ID || target.ProjectID != n.ProjectID {
			return ProjectWorkspace{}, ErrInvalid
		}
		if in.Placement == "inside" {
			parentID = &target.ID
		} else {
			parentID = target.ParentID
		}
	}
	oldParent := n.ParentID
	n.ParentID = parentID
	if err = validateNode(ctx, tx, n); err != nil {
		return ProjectWorkspace{}, err
	}
	previous, err := siblingIDs(ctx, tx, n.ProjectID, parentID)
	if err != nil {
		return ProjectWorkspace{}, err
	}
	desired := []int64{}
	for _, id := range previous {
		if id != n.ID {
			desired = append(desired, id)
		}
	}
	index := len(desired)
	if in.Placement == "before" || in.Placement == "after" {
		index = slices.Index(desired, *in.TargetID)
		if index < 0 {
			return ProjectWorkspace{}, ErrInvalid
		}
		if in.Placement == "after" {
			index++
		}
	}
	desired = slices.Insert(desired, index, n.ID)
	if !sameParent(oldParent, parentID) || !slices.Equal(previous, desired) {
		if _, err = updateNodeTx(ctx, tx, n); err != nil {
			return ProjectWorkspace{}, err
		}
		if sameParent(oldParent, parentID) {
			if err = bumpTree(ctx, tx, n.ProjectID); err != nil {
				return ProjectWorkspace{}, err
			}
		}
		if err = rankSiblings(ctx, tx, desired); err != nil {
			return ProjectWorkspace{}, err
		}
		if !sameParent(oldParent, parentID) {
			oldIDs, e := siblingIDs(ctx, tx, n.ProjectID, oldParent)
			if e != nil {
				return ProjectWorkspace{}, e
			}
			if err = rankSiblings(ctx, tx, oldIDs); err != nil {
				return ProjectWorkspace{}, err
			}
		}
	}
	out, err := projectSnapshotTx(ctx, tx, n.ProjectID)
	if err != nil {
		return out, err
	}
	return out, tx.Commit()
}
