package httpapi

import (
	"encoding/json"
	"fmt"
	"github.com/aleks/tinydocs/internal/store"
	"testing"
)

func TestMoveAPI(t *testing.T) {
	h := testHandler(t)
	call(t, h, "POST", "/api/projects", `{"name":"Order"}`, 200)
	for _, title := range []string{"Zulu", "Alpha"} {
		call(t, h, "POST", "/api/nodes", fmt.Sprintf(`{"project_id":1,"kind":"page","title":%q,"content":"<p>Text</p>"}`, title), 200)
	}
	path := "/api/nodes/2/move"
	call(t, h, "POST", path, `{"version":1,"tree_version":3,"placement":"before","target_id":1}`, 200)
	call(t, h, "POST", path, `{"version":1,"tree_version":3,"placement":"before","target_id":1}`, 409)
	call(t, h, "POST", path, `{"version":2,"tree_version":3,"placement":"root"}`, 409)
	call(t, h, "POST", path, `{"version":2,"tree_version":4,"placement":"inside","target_id":2}`, 400)
	call(t, h, "POST", path, `{"version":2,"tree_version":4,"placement":"inside","target_id":999}`, 404)
	for _, body := range []string{`{}`, `{"version":2,"tree_version":4,"placement":"inside"}`, `{"version":2,"tree_version":4,"placement":"root","unknown":1}`} {
		call(t, h, "POST", path, body, 400)
	}
	var w store.ProjectWorkspace
	r := call(t, h, "GET", "/api/projects/1", "", 200)
	if e := json.Unmarshal(r.Body.Bytes(), &w); e != nil {
		t.Fatal(e)
	}
	if w.Nodes[0].ID != 2 || w.Nodes[1].ID != 1 || w.Nodes[1].Version != 1 || w.Project.TreeVersion != 4 {
		t.Fatal(w)
	}
}
