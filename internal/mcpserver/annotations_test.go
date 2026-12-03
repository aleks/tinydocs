package mcpserver_test

import (
	"testing"

	"github.com/aleks/tinydocs/internal/mcpserver"
	"github.com/aleks/tinydocs/internal/store"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func TestAnnotationTools(t *testing.T) {
	for _, transport := range []string{"http", "memory"} {
		t.Run(transport, func(t *testing.T) {
			ctx, s := connect(t, transport)
			p := call[store.Project](t, ctx, s, "create_project", map[string]any{"name": "Feedback"})
			n := call[store.Node](t, ctx, s, "create_node", map[string]any{"project_id": p.ID, "kind": "page", "title": "Page", "content": "<p>Explain this step.</p>"})
			a := call[store.Annotation](t, ctx, s, "create_annotation", map[string]any{"node_id": n.ID, "document_version": n.Version, "quote": "this step", "body": "What input is required?"})
			d := call[store.Document](t, ctx, s, "get_node", map[string]any{"id": n.ID})
			if len(d.Annotations) != 1 || len(d.AnnotationBlocks) != 1 || d.Annotations[0].Body != a.Body {
				t.Fatal(d)
			}
			list := call[store.AnnotationList](t, ctx, s, "list_annotations", map[string]any{"status": "open", "project_id": p.ID})
			if len(list.Annotations) != 1 {
				t.Fatal(list)
			}
			a = call[store.Annotation](t, ctx, s, "update_annotation", map[string]any{"id": a.ID, "version": a.Version, "status": "resolved"})
			for _, args := range []map[string]any{{"id": a.ID, "version": 1, "body": "Stale"}, {"id": a.ID, "version": a.Version, "status": "bad"}} {
				r, e := s.CallTool(ctx, &mcp.CallToolParams{Name: "update_annotation", Arguments: args})
				if e != nil || !r.IsError {
					t.Fatal(r, e)
				}
			}
			n = call[store.Node](t, ctx, s, "update_node", map[string]any{"id": n.ID, "version": n.Version, "content": "<p>Removed passage.</p>"})
			a = call[store.Annotation](t, ctx, s, "get_annotation", map[string]any{"id": a.ID})
			if a.AnchorStatus != "detached" || a.Version != 3 {
				t.Fatal(a)
			}
			n = call[store.Node](t, ctx, s, "restore_node", map[string]any{"id": n.ID, "version": n.Version, "revision_version": 1})
			a = call[store.Annotation](t, ctx, s, "get_annotation", map[string]any{"id": a.ID})
			if a.AnchorStatus != "attached" || a.Status != "resolved" {
				t.Fatal(a)
			}
			r, e := s.CallTool(ctx, &mcp.CallToolParams{Name: "delete_annotation", Arguments: map[string]any{"id": a.ID, "version": a.Version, "confirm": false}})
			if e != nil || !r.IsError {
				t.Fatal(r, e)
			}
			call[mcpserver.OK](t, ctx, s, "delete_annotation", map[string]any{"id": a.ID, "version": a.Version, "confirm": true})
		})
	}
}
