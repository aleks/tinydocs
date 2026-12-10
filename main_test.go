package main

import (
	"bytes"
	"context"
	"encoding/json"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/aleks/tinydocs/internal/store"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func TestVersionDoesNotOpenDatabase(t *testing.T) {
	home := filepath.Join(t.TempDir(), "missing")
	t.Setenv("HOME", home)
	var out bytes.Buffer
	if e := runCLI(context.Background(), []string{"-version", "-db", filepath.Join(home, "should-not-exist.db")}, &out); e != nil {
		t.Fatal(e)
	}
	if !strings.HasPrefix(out.String(), "tinydocs ") {
		t.Fatal(out.String())
	}
	if _, e := os.Stat(home); !os.IsNotExist(e) {
		t.Fatal("version accessed database/home")
	}
}

func TestHTTPShutdownAndBindFailure(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- serveHTTP(ctx, http.NotFoundHandler(), "127.0.0.1:0") }()
	cancel()
	select {
	case e := <-done:
		if e != nil {
			t.Fatal(e)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("shutdown did not finish")
	}
	l, e := net.Listen("tcp", "127.0.0.1:0")
	if e != nil {
		t.Fatal(e)
	}
	defer func() { _ = l.Close() }()
	if e = serveHTTP(context.Background(), http.NotFoundHandler(), l.Addr().String()); e == nil {
		t.Fatal("bind unexpectedly succeeded")
	}
}

func TestStdioHelper(t *testing.T) {
	if os.Getenv("TINYDOCS_STDIO_HELPER") != "1" {
		return
	}
	if e := runCLI(context.Background(), []string{"-mcp-stdio", "-db", os.Getenv("TINYDOCS_TEST_DB")}, os.Stdout); e != nil {
		os.Exit(1)
	}
	os.Exit(0)
}

func TestMCPStdioProtocol(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestStdioHelper$")
	cmd.Env = append(os.Environ(), "TINYDOCS_STDIO_HELPER=1", "TINYDOCS_TEST_DB="+filepath.Join(t.TempDir(), "stdio.db"))
	client := mcp.NewClient(&mcp.Implementation{Name: "stdio-test", Version: "1"}, nil)
	s, e := client.Connect(ctx, &mcp.CommandTransport{Command: cmd, TerminateDuration: time.Second}, nil)
	if e != nil {
		t.Fatal(e)
	}
	defer func() { _ = s.Close() }()
	tools, e := s.ListTools(ctx, nil)
	if e != nil || len(tools.Tools) != 18 {
		t.Fatal("stdio tool catalog", tools, e)
	}
	r, e := s.CallTool(ctx, &mcp.CallToolParams{Name: "get_workspace", Arguments: map[string]any{}})
	if e != nil || r.IsError {
		t.Fatal("stdio workspace", r, e)
	}
	p := stdioCall[store.Project](t, ctx, s, "create_project", map[string]any{"name": "Stdio annotations"})
	n := stdioCall[store.Node](t, ctx, s, "create_node", map[string]any{"project_id": p.ID, "kind": "page", "title": "Review", "content": "<p>Hello world.</p>"})
	a := stdioCall[store.Annotation](t, ctx, s, "create_annotation", map[string]any{"node_id": n.ID, "document_version": n.Version, "quote": "world", "body": "Who is the audience?"})
	d := stdioCall[store.Document](t, ctx, s, "get_node", map[string]any{"id": n.ID})
	if len(d.Annotations) != 1 || len(d.AnnotationBlocks) != 1 || d.Annotations[0].ID != a.ID {
		t.Fatal(d)
	}
	a = stdioCall[store.Annotation](t, ctx, s, "update_annotation", map[string]any{"id": a.ID, "version": a.Version, "body": "New contributors.", "status": "resolved"})
	a = stdioCall[store.Annotation](t, ctx, s, "get_annotation", map[string]any{"id": a.ID})
	list := stdioCall[store.AnnotationList](t, ctx, s, "list_annotations", map[string]any{"node_id": n.ID, "status": "resolved"})
	if len(list.Annotations) != 1 || a.Status != "resolved" {
		t.Fatal(list, a)
	}
	r, e = s.CallTool(ctx, &mcp.CallToolParams{Name: "update_annotation", Arguments: map[string]any{"id": a.ID, "version": 1, "body": "Stale"}})
	if e != nil || !r.IsError {
		t.Fatal("stdio annotation conflict", r, e)
	}
	stdioCall[map[string]bool](t, ctx, s, "delete_annotation", map[string]any{"id": a.ID, "version": a.Version, "confirm": true})
	target := stdioCall[store.Node](t, ctx, s, "create_node", map[string]any{"project_id": p.ID, "kind": "folder", "title": "Parent"})
	project := stdioCall[store.ProjectWorkspace](t, ctx, s, "get_project", map[string]any{"id": p.ID})
	args := map[string]any{"id": n.ID, "version": n.Version, "tree_version": project.Project.TreeVersion, "placement": "inside", "target_id": target.ID}
	moved := stdioCall[store.ProjectWorkspace](t, ctx, s, "move_node", args)
	if moved.Project.TreeVersion != project.Project.TreeVersion+1 {
		t.Fatal(moved)
	}
	r, e = s.CallTool(ctx, &mcp.CallToolParams{Name: "move_node", Arguments: args})
	if e != nil || !r.IsError {
		t.Fatal("stdio stale move accepted", r, e)
	}
}

func stdioCall[T any](t *testing.T, ctx context.Context, s *mcp.ClientSession, name string, args any) T {
	t.Helper()
	r, e := s.CallTool(ctx, &mcp.CallToolParams{Name: name, Arguments: args})
	if e != nil || r.IsError {
		t.Fatalf("%s: %v %+v", name, e, r)
	}
	b, e := json.Marshal(r.StructuredContent)
	if e != nil {
		t.Fatal(e)
	}
	var out T
	if e = json.Unmarshal(b, &out); e != nil {
		t.Fatal(e)
	}
	return out
}
