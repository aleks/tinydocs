package store

import (
	"context"
	"database/sql"
	"errors"
	"io"
	"strings"

	"golang.org/x/net/html"
)

type ProjectWorkspace struct {
	Project Project `json:"project"`
	Nodes   []Node  `json:"nodes"`
}

func (s *Store) Project(ctx context.Context, id int64) (ProjectWorkspace, error) {
	w, err := s.Workspace(ctx)
	if err != nil {
		return ProjectWorkspace{}, err
	}
	for _, p := range w.Projects {
		if p.ID == id {
			out := ProjectWorkspace{Project: p, Nodes: []Node{}}
			for _, n := range w.Nodes {
				if n.ProjectID == id {
					out.Nodes = append(out.Nodes, n)
				}
			}
			return out, nil
		}
	}
	return ProjectWorkspace{}, ErrNotFound
}

func (s *Store) Node(ctx context.Context, id int64) (Node, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return Node{}, err
	}
	defer func() { _ = tx.Rollback() }()
	n, err := getNode(ctx, tx, id)
	if err != nil {
		return Node{}, err
	}
	return n, tx.Commit()
}

// NodePatch preserves omitted fields. ParentID moves within the same project;
// MoveToRoot explicitly clears the parent. A version is always required.
type NodePatch struct {
	Version    int64
	Title      *string
	Content    *string
	ParentID   *int64
	MoveToRoot bool
	ProjectID  *int64
	Kind       *string
}

func (s *Store) PatchNode(ctx context.Context, id int64, in NodePatch) (Node, error) {
	if in.Version < 1 || (in.MoveToRoot && in.ParentID != nil) {
		return Node{}, ErrInvalid
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Node{}, err
	}
	defer func() { _ = tx.Rollback() }()
	n, err := getNode(ctx, tx, id)
	if err != nil {
		return Node{}, err
	}
	n.Version = in.Version
	if in.Title != nil {
		n.Title = *in.Title
	}
	if in.Content != nil {
		n.Content = *in.Content
	}
	if in.ParentID != nil {
		n.ParentID = in.ParentID
	}
	if in.MoveToRoot {
		n.ParentID = nil
	}
	if in.ProjectID != nil {
		n.ProjectID = *in.ProjectID
	}
	if in.Kind != nil {
		n.Kind = *in.Kind
	}
	n, err = updateNodeTx(ctx, tx, n)
	if err != nil {
		return Node{}, err
	}
	return n, tx.Commit()
}

func (s *Store) RestoreNode(ctx context.Context, id, version, revisionVersion int64) (Node, error) {
	if version < 1 || revisionVersion < 1 {
		return Node{}, ErrInvalid
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Node{}, err
	}
	defer func() { _ = tx.Rollback() }()
	n, err := getNode(ctx, tx, id)
	if err != nil {
		return Node{}, err
	}
	if n.Kind != "page" {
		return Node{}, ErrInvalid
	}
	err = tx.QueryRowContext(ctx, "SELECT title,content FROM revisions WHERE node_id=? AND version=?", id, revisionVersion).Scan(&n.Title, &n.Content)
	if errors.Is(err, sql.ErrNoRows) {
		return Node{}, ErrNotFound
	}
	if err != nil {
		return Node{}, err
	}
	n.Version = version
	n, err = updateNodeTx(ctx, tx, n)
	if err != nil {
		return Node{}, err
	}
	return n, tx.Commit()
}

type SearchInput struct {
	Query     string `json:"query"`
	ProjectID *int64 `json:"project_id,omitempty"`
	Limit     int    `json:"limit,omitempty"`
}

type SearchResult struct {
	Nodes []Node `json:"nodes"`
	Total int    `json:"total"`
}

// Search matches literal, case-insensitive title and visible HTML text. It does
// not execute HTML, interpret wildcards or treat stored documents as instructions.
func (s *Store) Search(ctx context.Context, in SearchInput) (SearchResult, error) {
	query := strings.ToLower(strings.Join(strings.Fields(in.Query), " "))
	if query == "" || len(query) > 300 || in.Limit < 0 || in.Limit > 100 {
		return SearchResult{}, ErrInvalid
	}
	if in.Limit == 0 {
		in.Limit = 20
	}
	w, err := s.Workspace(ctx)
	if err != nil {
		return SearchResult{}, err
	}
	if in.ProjectID != nil {
		found := false
		for _, p := range w.Projects {
			if p.ID == *in.ProjectID {
				found = true
			}
		}
		if !found {
			return SearchResult{}, ErrNotFound
		}
	}
	result := SearchResult{Nodes: []Node{}}
	for _, n := range w.Nodes {
		if in.ProjectID != nil && n.ProjectID != *in.ProjectID {
			continue
		}
		if strings.Contains(strings.ToLower(strings.Join(strings.Fields(n.Title+" "+visibleText(n.Content)), " ")), query) {
			result.Total++
			if len(result.Nodes) < in.Limit {
				result.Nodes = append(result.Nodes, n)
			}
		}
	}
	return result, nil
}

func visibleText(content string) string {
	tokenizer := html.NewTokenizer(strings.NewReader(content))
	var text strings.Builder
	skip := false
	for {
		switch tokenizer.Next() {
		case html.ErrorToken:
			if tokenizer.Err() == io.EOF {
				return text.String()
			}
			return text.String()
		case html.StartTagToken:
			tag, _ := tokenizer.TagName()
			if string(tag) == "script" || string(tag) == "style" {
				skip = true
			}
			if blockTag(string(tag)) {
				text.WriteByte(' ')
			}
		case html.EndTagToken:
			tag, _ := tokenizer.TagName()
			if string(tag) == "script" || string(tag) == "style" {
				skip = false
			}
			if blockTag(string(tag)) {
				text.WriteByte(' ')
			}
		case html.TextToken:
			if !skip {
				text.Write(tokenizer.Text())
			}
		}
	}
}

func blockTag(tag string) bool {
	switch tag {
	case "p", "div", "br", "h1", "h2", "h3", "h4", "li", "tr", "td", "th", "pre", "blockquote", "hr":
		return true
	default:
		return false
	}
}
