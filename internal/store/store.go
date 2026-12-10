// Package store owns the SQLite document hierarchy and revision history.
package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

var (
	ErrNotFound = errors.New("not found")
	ErrConflict = errors.New("this document changed; reload before saving")
	ErrNotEmpty = errors.New("move or delete child items first")
	ErrInvalid  = errors.New("invalid input")
)

type Project struct {
	ID          int64  `json:"id"`
	Name        string `json:"name"`
	TreeVersion int64  `json:"tree_version"`
}

type Node struct {
	ID        int64  `json:"id"`
	ProjectID int64  `json:"project_id"`
	ParentID  *int64 `json:"parent_id"`
	Kind      string `json:"kind"`
	Title     string `json:"title"`
	Content   string `json:"content"`
	Version   int64  `json:"version"`
	UpdatedAt string `json:"updated_at"`
	Position  int64  `json:"position"`
}

type Revision struct {
	ID        int64  `json:"id"`
	NodeID    int64  `json:"node_id"`
	Title     string `json:"title"`
	Content   string `json:"content"`
	Version   int64  `json:"version"`
	CreatedAt string `json:"created_at"`
}

type Workspace struct {
	Projects []Project `json:"projects"`
	Nodes    []Node    `json:"nodes"`
}

type Store struct{ db *sql.DB }

func Open(path string) (*Store, error) {
	dsn := path
	if path != ":memory:" {
		absolute, err := filepath.Abs(path)
		if err != nil {
			return nil, err
		}
		dsn = (&url.URL{Scheme: "file", Path: filepath.ToSlash(absolute)}).String()
	}
	params := url.Values{"_pragma": {"foreign_keys(ON)", "busy_timeout(5000)"}}
	db, err := sql.Open("sqlite", dsn+"?"+params.Encode())
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	_, err = db.Exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS nodes (
 id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL REFERENCES projects(id),
 parent_id INTEGER REFERENCES nodes(id), kind TEXT NOT NULL CHECK(kind IN ('folder','page')),
 title TEXT NOT NULL, content TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS nodes_parent ON nodes(project_id,parent_id);
CREATE TABLE IF NOT EXISTS revisions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, node_id INTEGER NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
 title TEXT NOT NULL, content TEXT NOT NULL, version INTEGER NOT NULL, created_at TEXT NOT NULL,
 UNIQUE(node_id,version));
CREATE TABLE IF NOT EXISTS annotations (
 id INTEGER PRIMARY KEY AUTOINCREMENT, node_id INTEGER NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
 body TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('open','resolved')),
 quote TEXT NOT NULL, prefix TEXT NOT NULL, suffix TEXT NOT NULL,
 block_index INTEGER NOT NULL, start_offset INTEGER NOT NULL, end_offset INTEGER NOT NULL,
 anchor_status TEXT NOT NULL CHECK(anchor_status IN ('attached','detached')),
 created_version INTEGER NOT NULL, anchor_version INTEGER NOT NULL, version INTEGER NOT NULL,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS annotations_node ON annotations(node_id,id);`)
	if err != nil {
		_ = db.Close()
		return nil, err
	}
	if err = migrateOrdering(db); err != nil {
		_ = db.Close()
		return nil, err
	}
	return &Store{db: db}, nil
}

func (s *Store) Close() error { return s.db.Close() }

func validTitle(title string) bool { return strings.TrimSpace(title) != "" && len(title) <= 300 }

func (s *Store) Workspace(ctx context.Context) (Workspace, error) {
	w := Workspace{Projects: []Project{}, Nodes: []Node{}}
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return w, err
	}
	defer func() { _ = tx.Rollback() }()
	rows, err := tx.QueryContext(ctx, "SELECT id,name,tree_version FROM projects ORDER BY name COLLATE NOCASE,id")
	if err != nil {
		return w, err
	}
	for rows.Next() {
		var p Project
		if err = rows.Scan(&p.ID, &p.Name, &p.TreeVersion); err != nil {
			_ = rows.Close()
			return w, err
		}
		w.Projects = append(w.Projects, p)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return w, err
	}
	rows, err = tx.QueryContext(ctx, "SELECT "+nodeColumns+" FROM nodes ORDER BY project_id,parent_id,position,id")
	if err != nil {
		return w, err
	}
	for rows.Next() {
		n, e := scanNode(rows)
		if e != nil {
			_ = rows.Close()
			return w, e
		}
		w.Nodes = append(w.Nodes, n)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return w, err
	}
	return w, tx.Commit()
}

func (s *Store) CreateProject(ctx context.Context, name string) (Project, error) {
	if !validTitle(name) {
		return Project{}, ErrInvalid
	}
	name = strings.TrimSpace(name)
	r, err := s.db.ExecContext(ctx, "INSERT INTO projects(name) VALUES (?)", name)
	if err != nil {
		return Project{}, err
	}
	id, err := r.LastInsertId()
	return Project{ID: id, Name: name, TreeVersion: 1}, err
}

func (s *Store) RenameProject(ctx context.Context, id int64, name string) error {
	if !validTitle(name) {
		return ErrInvalid
	}
	r, err := s.db.ExecContext(ctx, "UPDATE projects SET name=? WHERE id=?", strings.TrimSpace(name), id)
	return affected(r, err)
}

func affected(r sql.Result, err error) error {
	if err != nil {
		return err
	}
	count, err := r.RowsAffected()
	if err != nil {
		return err
	}
	if count == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) DeleteProject(ctx context.Context, id int64) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var count int
	if err = tx.QueryRowContext(ctx, "SELECT count(*) FROM nodes WHERE project_id=?", id).Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return ErrNotEmpty
	}
	r, err := tx.ExecContext(ctx, "DELETE FROM projects WHERE id=?", id)
	if err = affected(r, err); err != nil {
		return err
	}
	return tx.Commit()
}

func getNode(ctx context.Context, tx *sql.Tx, id int64) (Node, error) {
	return scanNode(tx.QueryRowContext(ctx, "SELECT "+nodeColumns+" FROM nodes WHERE id=?", id))
}

const nodeColumns = "id,project_id,parent_id,kind,title,content,version,updated_at,position"

func scanNode(row interface{ Scan(...any) error }) (Node, error) {
	var n Node
	err := row.Scan(&n.ID, &n.ProjectID, &n.ParentID, &n.Kind, &n.Title, &n.Content, &n.Version, &n.UpdatedAt, &n.Position)
	if errors.Is(err, sql.ErrNoRows) {
		err = ErrNotFound
	}
	return n, err
}

func validateNode(ctx context.Context, tx *sql.Tx, n Node) error {
	if !validTitle(n.Title) || (n.Kind != "page" && n.Kind != "folder") || len(n.Content) > 1_000_000 || (n.Kind == "folder" && n.Content != "") {
		return ErrInvalid
	}
	var exists int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM projects WHERE id=?", n.ProjectID).Scan(&exists); err != nil {
		return err
	}
	if exists == 0 {
		return ErrNotFound
	}
	if n.ParentID == nil {
		return nil
	}
	parent, err := getNode(ctx, tx, *n.ParentID)
	if err != nil {
		return err
	}
	if parent.ProjectID != n.ProjectID {
		return fmt.Errorf("%w: parent must be in the same project", ErrInvalid)
	}
	// Walk ancestors rather than accepting a move that introduces a cycle.
	for {
		if parent.ID == n.ID {
			return fmt.Errorf("%w: an item cannot contain itself", ErrInvalid)
		}
		if parent.ParentID == nil {
			break
		}
		parent, err = getNode(ctx, tx, *parent.ParentID)
		if err != nil {
			return err
		}
	}
	return nil
}

func saveRevision(ctx context.Context, tx *sql.Tx, n Node) error {
	if n.Kind != "page" {
		return nil
	}
	_, err := tx.ExecContext(ctx, "INSERT INTO revisions(node_id,title,content,version,created_at) VALUES (?,?,?,?,?)", n.ID, n.Title, n.Content, n.Version, n.UpdatedAt)
	return err
}

func (s *Store) CreateNode(ctx context.Context, n Node) (Node, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Node{}, err
	}
	defer func() { _ = tx.Rollback() }()
	n.ID = 0
	if err = validateNode(ctx, tx, n); err != nil {
		return Node{}, err
	}
	n.Title = strings.TrimSpace(n.Title)
	n.Version = 1
	n.UpdatedAt = time.Now().UTC().Format(time.RFC3339Nano)
	n.Position, err = nextPosition(ctx, tx, n.ProjectID, n.ParentID)
	if err != nil {
		return Node{}, err
	}
	r, err := tx.ExecContext(ctx, "INSERT INTO nodes(project_id,parent_id,kind,title,content,version,updated_at,position) VALUES (?,?,?,?,?,?,?,?)", n.ProjectID, n.ParentID, n.Kind, n.Title, n.Content, n.Version, n.UpdatedAt, n.Position)
	if err != nil {
		return Node{}, err
	}
	n.ID, err = r.LastInsertId()
	if err != nil {
		return Node{}, err
	}
	if err = saveRevision(ctx, tx, n); err != nil {
		return Node{}, err
	}
	if err = bumpTree(ctx, tx, n.ProjectID); err != nil {
		return Node{}, err
	}
	return n, tx.Commit()
}

// UpdateNode requires the version read by the editor; all fields form one revision.
func (s *Store) UpdateNode(ctx context.Context, n Node) (Node, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Node{}, err
	}
	defer func() { _ = tx.Rollback() }()
	updated, err := updateNodeTx(ctx, tx, n)
	if err != nil {
		return Node{}, err
	}
	return updated, tx.Commit()
}

func updateNodeTx(ctx context.Context, tx *sql.Tx, n Node) (Node, error) {
	old, err := getNode(ctx, tx, n.ID)
	if err != nil {
		return Node{}, err
	}
	if old.Version != n.Version {
		return Node{}, ErrConflict
	}
	if n.ProjectID != old.ProjectID || n.Kind != old.Kind {
		return Node{}, fmt.Errorf("%w: project and kind cannot change", ErrInvalid)
	}
	if err = validateNode(ctx, tx, n); err != nil {
		return Node{}, err
	}
	n.Position = old.Position
	if !sameParent(old.ParentID, n.ParentID) {
		n.Position, err = nextPosition(ctx, tx, n.ProjectID, n.ParentID)
		if err != nil {
			return Node{}, err
		}
		if err = bumpTree(ctx, tx, n.ProjectID); err != nil {
			return Node{}, err
		}
	}
	n.Version++
	n.Title = strings.TrimSpace(n.Title)
	n.UpdatedAt = time.Now().UTC().Format(time.RFC3339Nano)
	_, err = tx.ExecContext(ctx, "UPDATE nodes SET parent_id=?,title=?,content=?,version=?,updated_at=?,position=? WHERE id=?", n.ParentID, n.Title, n.Content, n.Version, n.UpdatedAt, n.Position, n.ID)
	if err != nil {
		return Node{}, err
	}
	if err = saveRevision(ctx, tx, n); err != nil {
		return Node{}, err
	}
	if err = reanchorAnnotations(ctx, tx, old, n); err != nil {
		return Node{}, err
	}
	return n, nil
}

func (s *Store) DeleteNode(ctx context.Context, id, version int64) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	n, err := getNode(ctx, tx, id)
	if err != nil {
		return err
	}
	if n.Version != version {
		return ErrConflict
	}
	var count int
	if err = tx.QueryRowContext(ctx, "SELECT count(*) FROM nodes WHERE parent_id=?", id).Scan(&count); err != nil {
		return err
	}
	if count > 0 {
		return ErrNotEmpty
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM nodes WHERE id=?", id); err != nil {
		return err
	}
	if err = bumpTree(ctx, tx, n.ProjectID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) Revisions(ctx context.Context, id int64) ([]Revision, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err = getNode(ctx, tx, id); err != nil {
		return nil, err
	}
	rows, err := tx.QueryContext(ctx, "SELECT id,node_id,title,content,version,created_at FROM revisions WHERE node_id=? ORDER BY version DESC", id)
	if err != nil {
		return nil, err
	}
	result := []Revision{}
	for rows.Next() {
		var r Revision
		if err = rows.Scan(&r.ID, &r.NodeID, &r.Title, &r.Content, &r.Version, &r.CreatedAt); err != nil {
			_ = rows.Close()
			return nil, err
		}
		result = append(result, r)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return nil, err
	}
	return result, tx.Commit()
}
