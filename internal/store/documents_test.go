package store

import (
	"context"
	"errors"
	"testing"
)

func TestPartialUpdateRestoreAndSearch(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	p := mustProject(t, s, "One")
	other := mustProject(t, s, "Two")
	folder := mustNode(t, s, p, nil, "folder", "Guides")
	n := mustNode(t, s, p, &folder.ID, "page", "A guide")
	content := "<h2>Visible &amp; useful</h2><p>Find <strong>this</strong> sentence</p><script>secret-script-text</script>"
	n, err := s.PatchNode(ctx, n.ID, NodePatch{Version: n.Version, Content: &content})
	if err != nil {
		t.Fatal(err)
	}
	if n.ParentID == nil || *n.ParentID != folder.ID || n.Title != "A guide" {
		t.Fatal("omitted fields changed")
	}
	title := "Renamed"
	n, err = s.PatchNode(ctx, n.ID, NodePatch{Version: n.Version, Title: &title, MoveToRoot: true})
	if err != nil {
		t.Fatal(err)
	}
	if n.ParentID != nil || n.Content != content {
		t.Fatal("partial move lost content")
	}
	if _, err = s.PatchNode(ctx, n.ID, NodePatch{Version: 1, Title: &title}); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	if _, err = s.PatchNode(ctx, n.ID, NodePatch{Version: n.Version, ParentID: &folder.ID, MoveToRoot: true}); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
	for _, q := range []string{"visible & useful", "FIND THIS", "renamed"} {
		r, e := s.Search(ctx, SearchInput{Query: q})
		if e != nil || r.Total != 1 || len(r.Nodes) != 1 {
			t.Fatalf("query %q: %+v %v", q, r, e)
		}
	}
	for _, q := range []string{"<h2>", "secret-script-text"} {
		r, e := s.Search(ctx, SearchInput{Query: q})
		if e != nil || r.Total != 0 {
			t.Fatalf("hidden query: %+v %v", r, e)
		}
	}
	r, err := s.Search(ctx, SearchInput{Query: "renamed", ProjectID: &other.ID})
	if err != nil || r.Total != 0 {
		t.Fatal(r, err)
	}
	if _, err = s.Search(ctx, SearchInput{Query: " "}); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
	if _, err = s.Search(ctx, SearchInput{Query: "hi", Limit: 101}); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
	project, e := s.Project(ctx, p.ID)
	if e != nil || len(project.Nodes) != 2 {
		t.Fatal(project, e)
	}
	restored, err := s.RestoreNode(ctx, n.ID, n.Version, 1)
	if err != nil {
		t.Fatal(err)
	}
	if restored.Version != 4 || restored.Content != "" || restored.Title != "A guide" || restored.ParentID != nil {
		t.Fatalf("restore=%+v", restored)
	}
	if _, err = s.RestoreNode(ctx, n.ID, n.Version, 1); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	if _, err = s.RestoreNode(ctx, n.ID, restored.Version, 99); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
	if _, err = s.RestoreNode(ctx, folder.ID, folder.Version, 1); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
}
