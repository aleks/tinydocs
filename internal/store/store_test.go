package store

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func testStore(t *testing.T) *Store {
	t.Helper()
	s, err := Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := s.Close(); err != nil {
			t.Error(err)
		}
	})
	return s
}

func TestSQLiteFilenameIsNotAConnectionString(t *testing.T) {
	path := filepath.Join(t.TempDir(), "notes ?# café.db")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()
	mustProject(t, s, "Literal filename")
	if _, err = os.Stat(path); err != nil {
		t.Fatal(err)
	}
}

func TestVersionsAcrossIndependentConnections(t *testing.T) {
	path := filepath.Join(t.TempDir(), "shared.db")
	a, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = a.Close() }()
	b, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = b.Close() }()
	p := mustProject(t, a, "Shared")
	n := mustNode(t, a, p, nil, "page", "Shared page")
	stale, err := b.Node(context.Background(), n.ID)
	if err != nil {
		t.Fatal(err)
	}
	n.Title = "Accepted edit"
	if _, err = a.UpdateNode(context.Background(), n); err != nil {
		t.Fatal(err)
	}
	stale.Title = "Old edit"
	if _, err = b.UpdateNode(context.Background(), stale); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	current, err := b.Node(context.Background(), n.ID)
	if err != nil || current.Title != "Accepted edit" {
		t.Fatal(current, err)
	}
}
func mustProject(t *testing.T, s *Store, name string) Project {
	t.Helper()
	p, e := s.CreateProject(context.Background(), name)
	if e != nil {
		t.Fatal(e)
	}
	return p
}
func mustNode(t *testing.T, s *Store, p Project, parent *int64, kind, title string) Node {
	t.Helper()
	n, e := s.CreateNode(context.Background(), Node{ProjectID: p.ID, ParentID: parent, Kind: kind, Title: title})
	if e != nil {
		t.Fatal(e)
	}
	return n
}

func TestHierarchyAndRevisions(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	p := mustProject(t, s, "Engineering")
	folder := mustNode(t, s, p, nil, "folder", "Guides")
	page := mustNode(t, s, p, &folder.ID, "page", "Getting started")
	child := mustNode(t, s, p, &page.ID, "page", "Installation")
	page.Content = "<h2>Hello</h2><p>World</p>"
	saved, e := s.UpdateNode(ctx, page)
	if e != nil {
		t.Fatal(e)
	}
	if saved.Version != 2 {
		t.Fatalf("version=%d", saved.Version)
	}
	if _, e = s.UpdateNode(ctx, page); !errors.Is(e, ErrConflict) {
		t.Fatalf("stale save: %v", e)
	}
	if e = s.DeleteNode(ctx, saved.ID, 1); !errors.Is(e, ErrConflict) {
		t.Fatalf("stale delete: %v", e)
	}
	if e = s.DeleteNode(ctx, saved.ID, saved.Version); !errors.Is(e, ErrNotEmpty) {
		t.Fatalf("nonempty delete: %v", e)
	}
	if e = s.DeleteProject(ctx, p.ID); !errors.Is(e, ErrNotEmpty) {
		t.Fatalf("project delete: %v", e)
	}
	revisions, e := s.Revisions(ctx, page.ID)
	if e != nil {
		t.Fatal(e)
	}
	if len(revisions) != 2 || revisions[0].Content != saved.Content || revisions[1].Version != 1 {
		t.Fatalf("history=%+v", revisions)
	}
	// Restore content as a new revision rather than rewriting history.
	saved.Content = revisions[1].Content
	saved, e = s.UpdateNode(ctx, saved)
	if e != nil {
		t.Fatal(e)
	}
	if saved.Version != 3 {
		t.Fatal("restore must create version 3")
	}
	child.ParentID = nil
	if _, e = s.UpdateNode(ctx, child); e != nil {
		t.Fatal(e)
	}
	if e = s.DeleteNode(ctx, saved.ID, saved.Version); e != nil {
		t.Fatal(e)
	}
	if _, e = s.Revisions(ctx, page.ID); !errors.Is(e, ErrNotFound) {
		t.Fatalf("deleted revisions: %v", e)
	}
	w, e := s.Workspace(ctx)
	if e != nil {
		t.Fatal(e)
	}
	if len(w.Nodes) != 2 || len(w.Projects) != 1 {
		t.Fatalf("workspace=%+v", w)
	}
}

func TestInvalidMovesAndInput(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	p := mustProject(t, s, "One")
	other := mustProject(t, s, "Two")
	a := mustNode(t, s, p, nil, "folder", "A")
	b := mustNode(t, s, p, &a.ID, "page", "B")
	c := mustNode(t, s, p, &b.ID, "folder", "C")
	foreign := mustNode(t, s, other, nil, "page", "Foreign")
	for _, parent := range []int64{a.ID, b.ID, c.ID, foreign.ID} {
		n := a
		n.ParentID = &parent
		if _, err := s.UpdateNode(ctx, n); !errors.Is(err, ErrInvalid) {
			t.Errorf("parent=%d: %v", parent, err)
		}
	}
	for _, n := range []Node{{ProjectID: p.ID, Kind: "page", Title: " "}, {ProjectID: p.ID, Kind: "invalid", Title: "No"}, {ProjectID: p.ID, Kind: "folder", Title: "No", Content: "not empty"}} {
		if _, err := s.CreateNode(ctx, n); !errors.Is(err, ErrInvalid) {
			t.Errorf("invalid node: %v", err)
		}
	}
	if _, err := s.CreateProject(ctx, ""); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
	missing := int64(999)
	if _, err := s.CreateNode(ctx, Node{ProjectID: p.ID, ParentID: &missing, Kind: "page", Title: "Missing"}); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
	a.ProjectID = other.ID
	if _, err := s.UpdateNode(ctx, a); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
	if err := s.RenameProject(ctx, p.ID, "Renamed"); err != nil {
		t.Fatal(err)
	}
}

func TestConcurrentEditsOnlyOneWins(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	p := mustProject(t, s, "Concurrent")
	n := mustNode(t, s, p, nil, "page", "Page")
	var wg sync.WaitGroup
	results := make(chan error, 2)
	for range 2 {
		wg.Go(func() { _, err := s.UpdateNode(ctx, n); results <- err })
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
		t.Fatalf("success=%d conflicts=%d", success, conflicts)
	}
}

func TestPersistenceAndEmptyDeletion(t *testing.T) {
	path := filepath.Join(t.TempDir(), "persist.db")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	p := mustProject(t, s, "Saved")
	n := mustNode(t, s, p, nil, "page", "Saved page")
	if err = s.Close(); err != nil {
		t.Fatal(err)
	}
	s, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = s.Close() }()
	w, err := s.Workspace(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(w.Nodes) != 1 || w.Nodes[0].ID != n.ID {
		t.Fatal("page did not persist")
	}
	if err = s.DeleteNode(context.Background(), n.ID, n.Version); err != nil {
		t.Fatal(err)
	}
	if err = s.DeleteProject(context.Background(), p.ID); err != nil {
		t.Fatal(err)
	}
	if err = s.DeleteProject(context.Background(), p.ID); !errors.Is(err, ErrNotFound) {
		t.Fatal(err)
	}
}

func TestDeletedIDsAreNeverReused(t *testing.T) {
	s := testStore(t)
	ctx := context.Background()
	p := mustProject(t, s, "Original")
	n := mustNode(t, s, p, nil, "page", "Original")
	if err := s.DeleteNode(ctx, n.ID, n.Version); err != nil {
		t.Fatal(err)
	}
	next := mustNode(t, s, p, nil, "page", "Replacement")
	if next.ID == n.ID {
		t.Fatal("stale editor could target a replacement page")
	}
	if _, err := s.UpdateNode(ctx, n); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stale save targeted deleted ID: %v", err)
	}
}
