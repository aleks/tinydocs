package mcpserver_test

import (
	"github.com/aleks/tinydocs/internal/store"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"testing"
)

func TestMoveTool(t *testing.T) {
	for _, transport := range []string{"http", "memory"} {
		t.Run(transport, func(t *testing.T) {
			ctx, s := connect(t, transport)
			p := call[store.Project](t, ctx, s, "create_project", map[string]any{"name": "Order"})
			a := call[store.Node](t, ctx, s, "create_node", map[string]any{"project_id": p.ID, "kind": "page", "title": "A"})
			b := call[store.Node](t, ctx, s, "create_node", map[string]any{"project_id": p.ID, "kind": "folder", "title": "B"})
			w := call[store.ProjectWorkspace](t, ctx, s, "get_project", map[string]any{"id": p.ID})
			args := map[string]any{"id": a.ID, "version": a.Version, "tree_version": w.Project.TreeVersion, "placement": "inside", "target_id": b.ID}
			w = call[store.ProjectWorkspace](t, ctx, s, "move_node", args)
			for _, n := range w.Nodes {
				if n.ID == a.ID && (n.ParentID == nil || *n.ParentID != b.ID || n.Version != 2) {
					t.Fatal(n)
				}
			}
			r, e := s.CallTool(ctx, &mcp.CallToolParams{Name: "move_node", Arguments: args})
			if e != nil || !r.IsError {
				t.Fatal("stale move accepted", r, e)
			}
			args = map[string]any{"id": b.ID, "version": b.Version, "tree_version": w.Project.TreeVersion, "placement": "inside", "target_id": a.ID}
			r, e = s.CallTool(ctx, &mcp.CallToolParams{Name: "move_node", Arguments: args})
			if e != nil || !r.IsError {
				t.Fatal("cycle accepted", r, e)
			}
		})
	}
}
