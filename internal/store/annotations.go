package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf16"
	"unicode/utf8"

	"golang.org/x/net/html"
)

// Offsets are UTF-16 code units within one leaf text block, matching browser ranges.
// Blocks deliberately exclude diagrams and executable/embedded content.
type AnnotationBlock struct {
	Index int    `json:"index"`
	Text  string `json:"text"`
}

func annotationBlockTag(tag string) bool {
	switch tag {
	case "p", "h1", "h2", "h3", "h4", "pre", "li", "td", "th", "blockquote", "div":
		return true
	}
	return false
}

func excludedAnnotationNode(n *html.Node) bool {
	if n.Type != html.ElementNode {
		return false
	}
	switch n.Data {
	case "script", "style", "iframe", "object", "form", "svg", "math", "embed", "template":
		return true
	}
	if n.Data == "pre" {
		for _, a := range n.Attr {
			if a.Key == "data-type" && a.Val == "mermaid" {
				return true
			}
		}
	}
	return false
}

func annotationBlocks(content string) []AnnotationBlock {
	result := []AnnotationBlock{}
	root, err := html.Parse(strings.NewReader(content))
	if err != nil {
		return result
	}
	var text func(*html.Node) string
	text = func(n *html.Node) string {
		if excludedAnnotationNode(n) {
			return ""
		}
		if n.Type == html.TextNode {
			return n.Data
		}
		var b strings.Builder
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			b.WriteString(text(c))
		}
		return b.String()
	}
	var hasBlock func(*html.Node) bool
	hasBlock = func(n *html.Node) bool {
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			// A diagram is a block boundary even though its source is not annotatable.
			if c.Type == html.ElementNode && annotationBlockTag(c.Data) {
				return true
			}
			if !excludedAnnotationNode(c) && hasBlock(c) {
				return true
			}
		}
		return false
	}
	var walk func(*html.Node)
	walk = func(n *html.Node) {
		if excludedAnnotationNode(n) {
			return
		}
		if n.Type == html.ElementNode && annotationBlockTag(n.Data) && !hasBlock(n) {
			if value := text(n); strings.TrimSpace(value) != "" {
				result = append(result, AnnotationBlock{Index: len(result), Text: value})
			}
			return
		}
		for c := n.FirstChild; c != nil; c = c.NextSibling {
			walk(c)
		}
	}
	walk(root)
	return result
}

type Annotation struct {
	ID             int64  `json:"id"`
	NodeID         int64  `json:"node_id"`
	Body           string `json:"body"`
	Status         string `json:"status"`
	Quote          string `json:"quote"`
	Prefix         string `json:"prefix"`
	Suffix         string `json:"suffix"`
	BlockIndex     int    `json:"block_index"`
	Start          int    `json:"start"`
	End            int    `json:"end"`
	AnchorStatus   string `json:"anchor_status"`
	CreatedVersion int64  `json:"created_version"`
	AnchorVersion  int64  `json:"anchor_version"`
	Version        int64  `json:"version"`
	CreatedAt      string `json:"created_at"`
	UpdatedAt      string `json:"updated_at"`
}

type Document struct {
	Node
	Annotations      []Annotation      `json:"annotations"`
	AnnotationBlocks []AnnotationBlock `json:"annotation_blocks"`
}

// Document reads content, anchors and notes from the same database snapshot.
func (s *Store) Document(ctx context.Context, id int64) (Document, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return Document{}, err
	}
	defer func() { _ = tx.Rollback() }()
	n, err := getNode(ctx, tx, id)
	if err != nil {
		return Document{}, err
	}
	notes, err := annotationsTx(ctx, tx, id)
	if err != nil {
		return Document{}, err
	}
	blocks := []AnnotationBlock{}
	if n.Kind == "page" {
		blocks = annotationBlocks(n.Content)
	}
	return Document{Node: n, Annotations: notes, AnnotationBlocks: blocks}, tx.Commit()
}

const annotationColumns = "id,node_id,body,status,quote,prefix,suffix,block_index,start_offset,end_offset,anchor_status,created_version,anchor_version,version,created_at,updated_at"

type scanner interface{ Scan(...any) error }

func scanAnnotation(row scanner) (Annotation, error) {
	var a Annotation
	err := row.Scan(&a.ID, &a.NodeID, &a.Body, &a.Status, &a.Quote, &a.Prefix, &a.Suffix, &a.BlockIndex, &a.Start, &a.End, &a.AnchorStatus, &a.CreatedVersion, &a.AnchorVersion, &a.Version, &a.CreatedAt, &a.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		err = ErrNotFound
	}
	return a, err
}
func annotationsTx(ctx context.Context, tx *sql.Tx, nodeID int64) ([]Annotation, error) {
	rows, err := tx.QueryContext(ctx, "SELECT "+annotationColumns+" FROM annotations WHERE node_id=? ORDER BY id", nodeID)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []Annotation{}
	for rows.Next() {
		a, err := scanAnnotation(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}
func (s *Store) Annotation(ctx context.Context, id int64) (Annotation, error) {
	return scanAnnotation(s.db.QueryRowContext(ctx, "SELECT "+annotationColumns+" FROM annotations WHERE id=?", id))
}

// A quote is mandatory. Position can disambiguate creation only; later edits must
// have a unique contextual match. We never use "nearest occurrence" heuristics.
type CreateAnnotationInput struct {
	NodeID          int64  `json:"node_id"`
	DocumentVersion int64  `json:"document_version"`
	Quote           string `json:"quote"`
	Prefix          string `json:"prefix,omitempty"`
	Suffix          string `json:"suffix,omitempty"`
	BlockIndex      *int   `json:"block_index,omitempty"`
	Start           *int   `json:"start,omitempty"`
	Body            string `json:"body"`
}

type anchorMatch struct{ block, start, end int }

func quoteMatches(blocks []AnnotationBlock, quote, prefix, suffix string, blockIndex, start *int) []anchorMatch {
	out := []anchorMatch{}
	for _, b := range blocks {
		if blockIndex != nil && b.Index != *blockIndex {
			continue
		}
		offset16 := 0
		for from := 0; from <= len(b.Text); {
			p := strings.Index(b.Text[from:], quote)
			if p < 0 {
				break
			}
			p += from
			end := p + len(quote)
			offset := offset16 + len(utf16.Encode([]rune(b.Text[from:p])))
			if strings.HasSuffix(b.Text[:p], prefix) && strings.HasPrefix(b.Text[end:], suffix) {
				if start == nil || offset == *start {
					out = append(out, anchorMatch{b.Index, offset, offset + len(utf16.Encode([]rune(quote)))})
					if len(out) == 2 {
						return out
					}
				}
			}
			r, size := utf8.DecodeRuneInString(b.Text[p:])
			from = p + size
			offset16 = offset + utf16.RuneLen(r)
		}
	}
	return out
}
func validAnnotationBody(body string) bool {
	return strings.TrimSpace(body) != "" && len(body) <= 10_000 && utf8.ValidString(body)
}
func (s *Store) CreateAnnotation(ctx context.Context, in CreateAnnotationInput) (Annotation, error) {
	if !validAnnotationBody(in.Body) || strings.TrimSpace(in.Quote) == "" || len(in.Quote) > 10_000 || len(in.Prefix) > 1000 || len(in.Suffix) > 1000 || !utf8.ValidString(in.Quote+in.Prefix+in.Suffix) || in.DocumentVersion < 1 || (in.BlockIndex == nil) != (in.Start == nil) {
		return Annotation{}, ErrInvalid
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Annotation{}, err
	}
	defer func() { _ = tx.Rollback() }()
	n, err := getNode(ctx, tx, in.NodeID)
	if err != nil {
		return Annotation{}, err
	}
	if n.Kind != "page" {
		return Annotation{}, ErrInvalid
	}
	if n.Version != in.DocumentVersion {
		return Annotation{}, ErrConflict
	}
	blocks := annotationBlocks(n.Content)
	matches := quoteMatches(blocks, in.Quote, in.Prefix, in.Suffix, in.BlockIndex, in.Start)
	if len(matches) != 1 {
		return Annotation{}, fmt.Errorf("%w: quote must identify exactly one passage in one text block; supply context or block_index and start", ErrInvalid)
	}
	m := matches[0]
	var count int
	if err = tx.QueryRowContext(ctx, "SELECT count(*) FROM annotations WHERE node_id=?", n.ID).Scan(&count); err != nil {
		return Annotation{}, err
	}
	if count >= 500 {
		return Annotation{}, fmt.Errorf("%w: at most 500 annotations per document", ErrInvalid)
	}
	t := utf16.Encode([]rune(blocks[m.block].Text))
	// Slice on rune boundaries, keeping up to 32 Unicode characters of context.
	before := []rune(string(utf16.Decode(t[:m.start])))
	after := []rune(string(utf16.Decode(t[m.end:])))
	if len(before) > 32 {
		before = before[len(before)-32:]
	}
	if len(after) > 32 {
		after = after[:32]
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	a := Annotation{NodeID: n.ID, Body: in.Body, Status: "open", Quote: in.Quote, Prefix: string(before), Suffix: string(after), BlockIndex: m.block, Start: m.start, End: m.end, AnchorStatus: "attached", CreatedVersion: n.Version, AnchorVersion: n.Version, Version: 1, CreatedAt: now, UpdatedAt: now}
	r, err := tx.ExecContext(ctx, `INSERT INTO annotations(node_id,body,status,quote,prefix,suffix,block_index,start_offset,end_offset,anchor_status,created_version,anchor_version,version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, a.NodeID, a.Body, a.Status, a.Quote, a.Prefix, a.Suffix, a.BlockIndex, a.Start, a.End, a.AnchorStatus, a.CreatedVersion, a.AnchorVersion, a.Version, a.CreatedAt, a.UpdatedAt)
	if err != nil {
		return Annotation{}, err
	}
	a.ID, err = r.LastInsertId()
	if err != nil {
		return Annotation{}, err
	}
	return a, tx.Commit()
}

type UpdateAnnotationInput struct {
	ID      int64   `json:"id"`
	Version int64   `json:"version"`
	Body    *string `json:"body,omitempty"`
	Status  *string `json:"status,omitempty"`
}

func (s *Store) UpdateAnnotation(ctx context.Context, in UpdateAnnotationInput) (Annotation, error) {
	if in.Version < 1 || (in.Body == nil && in.Status == nil) || (in.Body != nil && !validAnnotationBody(*in.Body)) || (in.Status != nil && *in.Status != "open" && *in.Status != "resolved") {
		return Annotation{}, ErrInvalid
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Annotation{}, err
	}
	defer func() { _ = tx.Rollback() }()
	a, err := scanAnnotation(tx.QueryRowContext(ctx, "SELECT "+annotationColumns+" FROM annotations WHERE id=?", in.ID))
	if err != nil {
		return Annotation{}, err
	}
	if a.Version != in.Version {
		return Annotation{}, fmt.Errorf("%w: annotation changed; read it before editing", ErrConflict)
	}
	if in.Body != nil {
		a.Body = *in.Body
	}
	if in.Status != nil {
		a.Status = *in.Status
	}
	a.Version++
	a.UpdatedAt = time.Now().UTC().Format(time.RFC3339Nano)
	_, err = tx.ExecContext(ctx, "UPDATE annotations SET body=?,status=?,version=?,updated_at=? WHERE id=?", a.Body, a.Status, a.Version, a.UpdatedAt, a.ID)
	if err != nil {
		return Annotation{}, err
	}
	return a, tx.Commit()
}
func (s *Store) DeleteAnnotation(ctx context.Context, id, version int64) error {
	if version < 1 {
		return ErrInvalid
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	a, err := scanAnnotation(tx.QueryRowContext(ctx, "SELECT "+annotationColumns+" FROM annotations WHERE id=?", id))
	if err != nil {
		return err
	}
	if a.Version != version {
		return fmt.Errorf("%w: annotation changed; read it before deleting", ErrConflict)
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM annotations WHERE id=?", id); err != nil {
		return err
	}
	return tx.Commit()
}

type ListAnnotationsInput struct {
	NodeID    *int64 `json:"node_id,omitempty"`
	ProjectID *int64 `json:"project_id,omitempty"`
	Status    string `json:"status,omitempty"`
	Limit     int    `json:"limit,omitempty"`
	AfterID   int64  `json:"after_id,omitempty"`
}
type AnnotationList struct {
	Annotations []Annotation `json:"annotations"`
	NextAfterID *int64       `json:"next_after_id"`
}

func (s *Store) ListAnnotations(ctx context.Context, in ListAnnotationsInput) (AnnotationList, error) {
	if (in.Status != "" && in.Status != "open" && in.Status != "resolved") || in.Limit < 0 || in.Limit > 100 || in.AfterID < 0 {
		return AnnotationList{}, ErrInvalid
	}
	if in.Limit == 0 {
		in.Limit = 50
	}
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return AnnotationList{}, err
	}
	defer func() { _ = tx.Rollback() }()
	if in.NodeID != nil {
		if _, err = getNode(ctx, tx, *in.NodeID); err != nil {
			return AnnotationList{}, err
		}
	}
	if in.ProjectID != nil {
		var id int64
		err = tx.QueryRowContext(ctx, "SELECT id FROM projects WHERE id=?", *in.ProjectID).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			err = ErrNotFound
		}
		if err != nil {
			return AnnotationList{}, err
		}
	}
	rows, err := tx.QueryContext(ctx, "SELECT "+strings.ReplaceAll("a."+annotationColumns, ",", ",a.")+" FROM annotations a JOIN nodes n ON n.id=a.node_id WHERE a.id>? AND (? IS NULL OR a.node_id=?) AND (? IS NULL OR n.project_id=?) AND (?='' OR a.status=?) ORDER BY a.id LIMIT ?", in.AfterID, in.NodeID, in.NodeID, in.ProjectID, in.ProjectID, in.Status, in.Status, in.Limit+1)
	if err != nil {
		return AnnotationList{}, err
	}
	out := AnnotationList{Annotations: []Annotation{}}
	for rows.Next() {
		a, e := scanAnnotation(rows)
		if e != nil {
			_ = rows.Close()
			return out, e
		}
		out.Annotations = append(out.Annotations, a)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return out, err
	}
	if len(out.Annotations) > in.Limit {
		out.Annotations = out.Annotations[:in.Limit]
		id := out.Annotations[len(out.Annotations)-1].ID
		out.NextAfterID = &id
	}
	return out, tx.Commit()
}

func reanchorAnnotations(ctx context.Context, tx *sql.Tx, old, n Node) error {
	if n.Kind != "page" {
		return nil
	}
	notes, err := annotationsTx(ctx, tx, n.ID)
	if err != nil {
		return err
	}
	blocks := annotationBlocks(n.Content)
	for _, a := range notes {
		block, start, end, state := a.BlockIndex, a.Start, a.End, a.AnchorStatus
		if old.Content != n.Content {
			state = "detached"
			block = -1
			start = -1
			end = -1
			// Full original context is required. This intentionally prefers detached
			// notes over a plausible but unproven match when nearby text changes.
			matches := quoteMatches(blocks, a.Quote, a.Prefix, a.Suffix, nil, nil)
			if len(matches) == 1 {
				m := matches[0]
				block = m.block
				start = m.start
				end = m.end
				state = "attached"
			}
		}
		_, err = tx.ExecContext(ctx, "UPDATE annotations SET block_index=?,start_offset=?,end_offset=?,anchor_status=?,anchor_version=?,version=version+1,updated_at=? WHERE id=?", block, start, end, state, n.Version, n.UpdatedAt, a.ID)
		if err != nil {
			return err
		}
	}
	return nil
}
