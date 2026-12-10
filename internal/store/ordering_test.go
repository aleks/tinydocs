package store

import (
	"context"
	"database/sql"
	"errors"
	"path/filepath"
	"slices"
	"testing"
)

func TestOrderingMigration(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.db")
	db, e := sql.Open("sqlite", path)
	if e != nil {
		t.Fatal(e)
	}
	_, e = db.Exec(`CREATE TABLE projects(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL);
 CREATE TABLE nodes(id INTEGER PRIMARY KEY AUTOINCREMENT,project_id INTEGER NOT NULL,parent_id INTEGER,kind TEXT NOT NULL,title TEXT NOT NULL,content TEXT NOT NULL,version INTEGER NOT NULL,updated_at TEXT NOT NULL);
 INSERT INTO projects VALUES(1,'Legacy');
 INSERT INTO nodes VALUES(1,1,NULL,'page','Zulu','<p>Text</p>',7,'unchanged'),(2,1,NULL,'page','alpha','',1,''),(3,1,NULL,'folder','Alpha','',1,''),(4,1,1,'page','Child','',1,'');`)
	if e != nil {
		t.Fatal(e)
	}
	_ = db.Close()
	s, e := Open(path)
	if e != nil {
		t.Fatal(e)
	}
	ctx := context.Background()
	w, e := s.Workspace(ctx)
	if e != nil {
		t.Fatal(e)
	}
	if got := []int64{w.Nodes[0].ID, w.Nodes[1].ID, w.Nodes[2].ID}; !slices.Equal(got, []int64{2, 3, 1}) {
		t.Fatal(got)
	}
	n, e := s.Node(ctx, 1)
	if e != nil || n.Version != 7 || n.UpdatedAt != "unchanged" || n.Position != 2 {
		t.Fatal(n, e)
	}
	if _, e = s.MoveNode(ctx, MoveNodeInput{ID: 1, Version: 7, TreeVersion: 1, Placement: "before", TargetID: &w.Nodes[0].ID}); e != nil {
		t.Fatal(e)
	}
	_ = s.Close()
	s, e = Open(path)
	if e != nil {
		t.Fatal(e)
	}
	defer func() { _ = s.Close() }()
	w, e = s.Workspace(ctx)
	if e != nil || w.Nodes[0].ID != 1 || w.Projects[0].TreeVersion != 2 {
		t.Fatal(w, e)
	}
}

func TestMoveNodeOrderAndSafety(t *testing.T) {
	s, e := Open(filepath.Join(t.TempDir(), "order.db"))
	if e != nil {
		t.Fatal(e)
	}
	defer func() { _ = s.Close() }()
	ctx := context.Background()
	p, e := s.CreateProject(ctx, "Project")
	if e != nil {
		t.Fatal(e)
	}
	create := func(title string, parent *int64) Node {
		t.Helper()
		n, e := s.CreateNode(ctx, Node{ProjectID: p.ID, ParentID: parent, Kind: "page", Title: title, Content: "<p>Keep this</p>"})
		if e != nil {
			t.Fatal(e)
		}
		return n
	}
	a, b, c := create("Zulu", nil), create("Alpha", nil), create("Middle", nil)
	child := create("Child", &a.ID)
	note, e := s.CreateAnnotation(ctx, CreateAnnotationInput{NodeID: a.ID, DocumentVersion: a.Version, Quote: "Keep", Body: "Check this"})
	if e != nil {
		t.Fatal(e)
	}
	move := func(n Node, placement string, target *int64) ProjectWorkspace {
		t.Helper()
		w, e := s.Project(ctx, p.ID)
		if e != nil {
			t.Fatal(e)
		}
		out, e := s.MoveNode(ctx, MoveNodeInput{ID: n.ID, Version: n.Version, TreeVersion: w.Project.TreeVersion, Placement: placement, TargetID: target})
		if e != nil {
			t.Fatal(e)
		}
		return out
	}
	w := move(c, "before", &a.ID)
	if !slices.Equal([]int64{w.Nodes[0].ID, w.Nodes[1].ID, w.Nodes[2].ID}, []int64{c.ID, a.ID, b.ID}) {
		t.Fatal(w)
	}
	c, e = s.Node(ctx, c.ID)
	if e != nil || c.Version != 2 {
		t.Fatal(c, e)
	}
	aNow, e := s.Node(ctx, a.ID)
	if e != nil || aNow.Version != 1 {
		t.Fatal("neighbour version changed", aNow, e)
	}
	tree := w.Project.TreeVersion
	w = move(c, "before", &a.ID)
	if w.Project.TreeVersion != tree {
		t.Fatal("no-op changes tree")
	}
	move(a, "inside", &b.ID)
	a, e = s.Node(ctx, a.ID)
	if e != nil || a.ParentID == nil || *a.ParentID != b.ID || a.Content != "<p>Keep this</p>" {
		t.Fatal(a, e)
	}
	doc, e := s.Document(ctx, a.ID)
	if e != nil || len(doc.Annotations) != 1 || doc.Annotations[0].ID != note.ID || doc.Annotations[0].AnchorStatus != "attached" || doc.Annotations[0].AnchorVersion != a.Version {
		t.Fatal(doc, e)
	}
	gotChild, e := s.Node(ctx, child.ID)
	if e != nil || *gotChild.ParentID != a.ID || gotChild.Version != 1 {
		t.Fatal(gotChild, e)
	}
	w, e = s.Project(ctx, p.ID)
	if e != nil {
		t.Fatal(e)
	}
	for _, in := range []MoveNodeInput{
		{ID: b.ID, Version: b.Version, TreeVersion: w.Project.TreeVersion, Placement: "inside", TargetID: &child.ID},
		{ID: a.ID, Version: a.Version, TreeVersion: w.Project.TreeVersion, Placement: "before", TargetID: &a.ID},
		{ID: a.ID, Version: a.Version, TreeVersion: w.Project.TreeVersion, Placement: "root", TargetID: &b.ID},
		{ID: a.ID, Version: a.Version, TreeVersion: w.Project.TreeVersion, Placement: "inside"},
	} {
		if _, e = s.MoveNode(ctx, in); !errors.Is(e, ErrInvalid) {
			t.Fatal(in, e)
		}
	}
	if _, e = s.MoveNode(ctx, MoveNodeInput{ID: a.ID, Version: 1, TreeVersion: w.Project.TreeVersion, Placement: "root"}); !errors.Is(e, ErrConflict) {
		t.Fatal(e)
	}
	stale := w.Project.TreeVersion
	create("New", nil)
	if _, e = s.MoveNode(ctx, MoveNodeInput{ID: a.ID, Version: a.Version, TreeVersion: stale, Placement: "root"}); !errors.Is(e, ErrConflict) {
		t.Fatal(e)
	}
	other, e := s.CreateProject(ctx, "Other")
	if e != nil {
		t.Fatal(e)
	}
	foreign, e := s.CreateNode(ctx, Node{ProjectID: other.ID, Kind: "folder", Title: "Foreign"})
	if e != nil {
		t.Fatal(e)
	}
	w, e = s.Project(ctx, p.ID)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.MoveNode(ctx, MoveNodeInput{ID: a.ID, Version: a.Version, TreeVersion: w.Project.TreeVersion, Placement: "after", TargetID: &foreign.ID}); !errors.Is(e, ErrInvalid) {
		t.Fatal(e)
	}
	move(a, "root", nil)
	a, e = s.Node(ctx, a.ID)
	if e != nil || a.ParentID != nil {
		t.Fatal(a, e)
	}
	a, e = s.RestoreNode(ctx, a.ID, a.Version, 1)
	if e != nil || a.ParentID != nil || a.Position != 3 {
		t.Fatal("restore changed order", a, e)
	}
	a.Title = "Renamed"
	a, e = s.UpdateNode(ctx, a)
	if e != nil || a.Position != 3 {
		t.Fatal("edit changed order", a, e)
	}
}

func TestConcurrentMovesDoNotLoseOrdering(t *testing.T) {
	path := filepath.Join(t.TempDir(), "concurrent.db")
	s, e := Open(path)
	if e != nil {
		t.Fatal(e)
	}
	defer func() { _ = s.Close() }()
	other, e := Open(path)
	if e != nil {
		t.Fatal(e)
	}
	defer func() { _ = other.Close() }()
	ctx := context.Background()
	p, e := s.CreateProject(ctx, "Concurrent")
	if e != nil {
		t.Fatal(e)
	}
	nodes := []Node{}
	for _, title := range []string{"A", "B", "C"} {
		n, e := s.CreateNode(ctx, Node{ProjectID: p.ID, Kind: "page", Title: title})
		if e != nil {
			t.Fatal(e)
		}
		nodes = append(nodes, n)
	}
	w, e := s.Project(ctx, p.ID)
	if e != nil {
		t.Fatal(e)
	}
	start := make(chan struct{})
	results := make(chan error, 2)
	for i, store := range []*Store{s, other} {
		go func() {
			<-start
			_, e := store.MoveNode(ctx, MoveNodeInput{ID: nodes[i+1].ID, Version: 1, TreeVersion: w.Project.TreeVersion, Placement: "before", TargetID: &nodes[0].ID})
			results <- e
		}()
	}
	close(start)
	successes := 0
	for range 2 {
		err := <-results
		if err == nil {
			successes++
			continue
		}
		var coded interface{ Code() int }
		if !errors.Is(err, ErrConflict) && !(errors.As(err, &coded) && (coded.Code()&255 == 5 || coded.Code()&255 == 6)) {
			t.Fatal(err)
		}
	}
	if successes != 1 {
		t.Fatalf("accepted %d concurrent moves", successes)
	}
	next, e := s.Project(ctx, p.ID)
	if e != nil || next.Project.TreeVersion != w.Project.TreeVersion+1 {
		t.Fatal(next, e)
	}
	for i, n := range next.Nodes {
		if n.Position != int64(i) {
			t.Fatal(next)
		}
	}
}
