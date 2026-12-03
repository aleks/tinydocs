package httpapi

import (
	"encoding/json"
	"fmt"
	"testing"

	"github.com/aleks/tinydocs/internal/store"
)

func TestAnnotationAPI(t *testing.T) {
	h := testHandler(t)
	var p store.Project
	if err := json.Unmarshal(call(t, h, "POST", "/api/projects", `{"name":"Notes"}`, 200).Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	var n store.Node
	if err := json.Unmarshal(call(t, h, "POST", "/api/nodes", fmt.Sprintf(`{"project_id":%d,"kind":"page","title":"Page","content":"<p>Hello world.</p>"}`, p.ID), 200).Body.Bytes(), &n); err != nil {
		t.Fatal(err)
	}
	var a store.Annotation
	body := fmt.Sprintf(`{"node_id":%d,"document_version":1,"quote":"world","body":"Please clarify."}`, n.ID)
	if err := json.Unmarshal(call(t, h, "POST", "/api/annotations", body, 200).Body.Bytes(), &a); err != nil {
		t.Fatal(err)
	}
	path := fmt.Sprintf("/api/annotations/%d", a.ID)
	call(t, h, "GET", path, "", 200)
	var doc store.Document
	if err := json.Unmarshal(call(t, h, "GET", fmt.Sprintf("/api/nodes/%d", n.ID), "", 200).Body.Bytes(), &doc); err != nil || len(doc.Annotations) != 1 || len(doc.AnnotationBlocks) != 1 {
		t.Fatal(doc, err)
	}
	call(t, h, "GET", fmt.Sprintf("/api/annotations?project_id=%d&status=open&limit=1", p.ID), "", 200)
	call(t, h, "PATCH", path, `{"version":1,"status":"resolved"}`, 200)
	call(t, h, "PATCH", path, `{"version":1,"body":"Stale"}`, 409)
	call(t, h, "PATCH", path, `{"version":2,"body":""}`, 400)
	call(t, h, "PATCH", path, `{"version":2,"status":"invalid"}`, 400)
	call(t, h, "POST", "/api/annotations", fmt.Sprintf(`{"node_id":%d,"document_version":99,"quote":"world","body":"Stale"}`, n.ID), 409)
	call(t, h, "GET", "/api/annotations?limit=-1", "", 400)
	call(t, h, "GET", "/api/annotations?status=invalid", "", 400)
	call(t, h, "GET", "/api/annotations?node_id=999999", "", 404)
	call(t, h, "GET", "/api/annotations?project_id=999999", "", 404)
	call(t, h, "DELETE", path+"?version=2", "", 400)
	call(t, h, "DELETE", path+"?version=1&confirm=true", "", 409)
	call(t, h, "DELETE", path+"?version=2&confirm=true", "", 200)
	call(t, h, "GET", path, "", 404)
}
