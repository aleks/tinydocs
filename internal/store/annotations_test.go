package store

import (
	"context"
	"errors"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
)

func TestAnnotationBlocks(t *testing.T) {
	content := `<h2>Title &amp; notes</h2><blockquote><p>Hello <strong>😀 world</strong><br>next</p></blockquote><ul><li>Task</li><li><p>Nested</p></li></ul><table><tr><td>Cell</td><td><p>Cell two</p></td></tr></table><pre data-type="mermaid"><code>flowchart TD</code></pre><script>hidden</script><style>hidden</style><p>Visible<svg><text>hidden</text></svg><img src=x></p><pre><code>print("Hello")</code></pre>`
	blocks := annotationBlocks(content)
	text := []string{}
	for i, b := range blocks {
		if b.Index != i {
			t.Fatal(b)
		}
		text = append(text, b.Text)
	}
	want := []string{"Title & notes", "Hello 😀 worldnext", "Task", "Nested", "Cell", "Cell two", "Visible", `print("Hello")`}
	if !reflect.DeepEqual(text, want) {
		t.Fatalf("%q != %q", text, want)
	}
}

func annotationPage(t *testing.T, s *Store, content string) Node {
	t.Helper()
	p := mustProject(t, s, "Annotations")
	n, err := s.CreateNode(context.Background(), Node{ProjectID: p.ID, Kind: "page", Title: "Page", Content: content})
	if err != nil {
		t.Fatal(err)
	}
	return n
}
func mustAnnotation(t *testing.T, s *Store, n Node, quote string) Annotation {
	t.Helper()
	a, err := s.CreateAnnotation(context.Background(), CreateAnnotationInput{NodeID: n.ID, DocumentVersion: n.Version, Quote: quote, Body: "Please clarify this passage."})
	if err != nil {
		t.Fatal(err)
	}
	return a
}

func TestAnnotationsLifecycleAndHistory(t *testing.T) {
	ctx := context.Background()
	s := testStore(t)
	n := annotationPage(t, s, "<p>Hello 😀 world &amp; friends.</p>")
	a := mustAnnotation(t, s, n, "world")
	if a.Start != 9 || a.End != 14 || a.CreatedVersion != 1 || a.Version != 1 {
		t.Fatal(a)
	}
	doc, err := s.Document(ctx, n.ID)
	if err != nil || len(doc.Annotations) != 1 || len(doc.AnnotationBlocks) != 1 || doc.Content != n.Content {
		t.Fatal(doc, err)
	}
	body := "<script>Not executable</script>\nWhat does this mean?"
	a, err = s.UpdateAnnotation(ctx, UpdateAnnotationInput{ID: a.ID, Version: a.Version, Body: &body})
	if err != nil || a.Body != body {
		t.Fatal(a, err)
	}
	if _, err = s.UpdateAnnotation(ctx, UpdateAnnotationInput{ID: a.ID, Version: 1, Body: &body}); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	if err = s.DeleteAnnotation(ctx, a.ID, 1); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	resolved := "resolved"
	a, err = s.UpdateAnnotation(ctx, UpdateAnnotationInput{ID: a.ID, Version: a.Version, Status: &resolved})
	if err != nil || a.Status != resolved {
		t.Fatal(a, err)
	}
	r, err := s.Revisions(ctx, n.ID)
	if err != nil || len(r) != 1 {
		t.Fatal(r, err)
	}
	current, err := s.Node(ctx, n.ID)
	if err != nil || current.Version != 1 || current.Content != n.Content {
		t.Fatal(current, err)
	}
	if err = s.DeleteAnnotation(ctx, a.ID, a.Version); err != nil {
		t.Fatal(err)
	}
	if _, err = s.Annotation(ctx, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
}

func TestAnnotationReattachmentAndRestore(t *testing.T) {
	ctx := context.Background()
	s := testStore(t)
	n := annotationPage(t, s, "<p>First paragraph.</p><p>Please explain the deployment step.</p>")
	a := mustAnnotation(t, s, n, "deployment")
	original := a
	content := "<p>Inserted paragraph.</p>" + n.Content
	n, err := s.PatchNode(ctx, n.ID, NodePatch{Version: n.Version, Content: &content})
	if err != nil {
		t.Fatal(err)
	}
	a, err = s.Annotation(ctx, a.ID)
	if err != nil || a.BlockIndex != 2 || a.AnchorStatus != "attached" || a.AnchorVersion != 2 || a.Version != 2 {
		t.Fatal(a, err)
	}
	content += "<p>Please explain the deployment step.</p>"
	n, err = s.PatchNode(ctx, n.ID, NodePatch{Version: n.Version, Content: &content})
	if err != nil {
		t.Fatal(err)
	}
	a, err = s.Annotation(ctx, a.ID)
	if err != nil || a.AnchorStatus != "detached" || a.Start != -1 || a.BlockIndex != -1 {
		t.Fatal(a, err)
	}
	n, err = s.RestoreNode(ctx, n.ID, n.Version, 1)
	if err != nil {
		t.Fatal(err)
	}
	a, err = s.Annotation(ctx, a.ID)
	if err != nil || a.AnchorStatus != "attached" || a.CreatedVersion != original.CreatedVersion || a.Quote != original.Quote || a.Prefix != original.Prefix {
		t.Fatal(a, err)
	}
	content = "<p>The passage was removed.</p>"
	n, err = s.PatchNode(ctx, n.ID, NodePatch{Version: n.Version, Content: &content})
	if err != nil {
		t.Fatal(err)
	}
	a, err = s.Annotation(ctx, a.ID)
	if err != nil || a.AnchorStatus != "detached" {
		t.Fatal(a, err)
	}
	if err = s.DeleteNode(ctx, n.ID, n.Version); err != nil {
		t.Fatal(err)
	}
	if _, err = s.Annotation(ctx, a.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
}

func TestAnnotationCreationValidationAndDisambiguation(t *testing.T) {
	ctx := context.Background()
	s := testStore(t)
	n := annotationPage(t, s, "<p>Same word. Same word.</p><p>Same word.</p><pre data-type=\"mermaid\"><code>Diagram only</code></pre>")
	base := CreateAnnotationInput{NodeID: n.ID, DocumentVersion: 1, Quote: "Same", Body: "Comment"}
	if _, err := s.CreateAnnotation(ctx, base); !errors.Is(err, ErrInvalid) {
		t.Fatal("ambiguous", err)
	}
	block, start := 0, 11
	base.BlockIndex = &block
	base.Start = &start
	a, err := s.CreateAnnotation(ctx, base)
	if err != nil || a.Start != 11 {
		t.Fatal(a, err)
	}
	base.BlockIndex = nil
	base.Start = nil
	base.Prefix = "word. "
	a, err = s.CreateAnnotation(ctx, base)
	if err != nil || a.Start != 11 {
		t.Fatal(a, err)
	}
	tests := []CreateAnnotationInput{
		{NodeID: n.ID, DocumentVersion: 1, Quote: "Diagram only", Body: "Comment"},
		{NodeID: n.ID, DocumentVersion: 1, Quote: "word.Same", Body: "Comment"},
		{NodeID: n.ID, DocumentVersion: 1, Quote: "missing", Body: "Comment"},
		{NodeID: n.ID, DocumentVersion: 1, Quote: "Same", Body: " "},
		{NodeID: n.ID, DocumentVersion: 1, Quote: "Same", Body: strings.Repeat("x", 10001)},
		{NodeID: n.ID, DocumentVersion: 1, Quote: "Same", Body: "Comment", Start: &start},
	}
	for _, in := range tests {
		if _, err = s.CreateAnnotation(ctx, in); !errors.Is(err, ErrInvalid) {
			t.Fatal(in, err)
		}
	}
	base.DocumentVersion = 2
	if _, err = s.CreateAnnotation(ctx, base); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	folder := mustNode(t, s, mustProject(t, s, "Folders"), nil, "folder", "Folder")
	base.NodeID = folder.ID
	base.DocumentVersion = 1
	if _, err = s.CreateAnnotation(ctx, base); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
}

func TestAnnotationListPaginationAndPersistence(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "notes.db")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	n := annotationPage(t, s, "<p>A unique passage.</p>")
	a := mustAnnotation(t, s, n, "unique")
	b := mustAnnotation(t, s, n, "passage")
	status := "resolved"
	if _, err = s.UpdateAnnotation(ctx, UpdateAnnotationInput{ID: b.ID, Version: 1, Status: &status}); err != nil {
		t.Fatal(err)
	}
	list, err := s.ListAnnotations(ctx, ListAnnotationsInput{ProjectID: &n.ProjectID, Limit: 1})
	if err != nil || len(list.Annotations) != 1 || list.Annotations[0].ID != a.ID || list.NextAfterID == nil {
		t.Fatal(list, err)
	}
	list, err = s.ListAnnotations(ctx, ListAnnotationsInput{AfterID: *list.NextAfterID, Limit: 1})
	if err != nil || len(list.Annotations) != 1 || list.Annotations[0].ID != b.ID || list.NextAfterID != nil {
		t.Fatal(list, err)
	}
	list, err = s.ListAnnotations(ctx, ListAnnotationsInput{NodeID: &n.ID, Status: "open"})
	if err != nil || len(list.Annotations) != 1 {
		t.Fatal(list, err)
	}
	if err = s.Close(); err != nil {
		t.Fatal(err)
	}
	s, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()
	doc, err := s.Document(ctx, n.ID)
	if err != nil || len(doc.Annotations) != 2 || doc.Annotations[0].Quote != "unique" {
		t.Fatal(doc, err)
	}
}

func TestConcurrentAnnotationEdits(t *testing.T) {
	ctx := context.Background()
	s := testStore(t)
	n := annotationPage(t, s, "<p>Shared text.</p>")
	a := mustAnnotation(t, s, n, "text")
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			body := "New note"
			_, err := s.UpdateAnnotation(ctx, UpdateAnnotationInput{ID: a.ID, Version: a.Version, Body: &body})
			results <- err
		}()
	}
	wg.Wait()
	close(results)
	success, conflicts := 0, 0
	for err := range results {
		if err == nil {
			success++
		} else if errors.Is(err, ErrConflict) {
			conflicts++
		} else {
			t.Fatal(err)
		}
	}
	if success != 1 || conflicts != 1 {
		t.Fatal(success, conflicts)
	}
}

func TestAnnotationMigrationAndTransactionalReconciliation(t *testing.T) {
	ctx := context.Background()
	path := filepath.Join(t.TempDir(), "upgrade.db")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	n := annotationPage(t, s, "<p>Existing page text.</p>")
	// Simulate the prior schema using only this disposable fixture.
	if _, err = s.db.Exec("DROP TABLE annotations"); err != nil {
		t.Fatal(err)
	}
	if err = s.Close(); err != nil {
		t.Fatal(err)
	}
	s, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()
	d, err := s.Document(ctx, n.ID)
	if err != nil || d.Content != n.Content || len(d.Annotations) != 0 || len(d.AnnotationBlocks) != 1 {
		t.Fatal(d, err)
	}
	a := mustAnnotation(t, s, n, "page")
	if _, err = s.db.Exec(`CREATE TRIGGER reject_anchor_update BEFORE UPDATE ON annotations BEGIN SELECT RAISE(ABORT,'test rollback'); END;`); err != nil {
		t.Fatal(err)
	}
	content := "<p>Changed content.</p>"
	if _, err = s.PatchNode(ctx, n.ID, NodePatch{Version: n.Version, Content: &content}); err == nil {
		t.Fatal("expected rollback")
	}
	current, err := s.Document(ctx, n.ID)
	if err != nil || current.Version != 1 || current.Content != n.Content || current.Annotations[0].Version != a.Version {
		t.Fatal(current, err)
	}
	history, err := s.Revisions(ctx, n.ID)
	if err != nil || len(history) != 1 {
		t.Fatal(history, err)
	}
}

func TestAnnotationLimit(t *testing.T) {
	ctx := context.Background()
	s := testStore(t)
	n := annotationPage(t, s, "<p>Bounded notes.</p>")
	// Seed through the production operations to verify the boundary exactly.
	for range 500 {
		mustAnnotation(t, s, n, "notes")
	}
	if _, err := s.CreateAnnotation(ctx, CreateAnnotationInput{NodeID: n.ID, DocumentVersion: 1, Quote: "notes", Body: "One too many"}); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
	d, err := s.Document(ctx, n.ID)
	if err != nil || len(d.Annotations) != 500 {
		t.Fatal(len(d.Annotations), err)
	}
}
