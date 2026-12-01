package httpapi

import (
	"encoding/json"
	"fmt"
	"testing"

	"github.com/aleks/tinydocs/internal/store"
)

func TestMermaidSourceRoundTripAndRestore(t *testing.T) {
	h := testHandler(t)
	var project store.Project
	if err := json.Unmarshal(call(t, h, "POST", "/api/projects", `{"name":"Diagram API"}`, 200).Body.Bytes(), &project); err != nil {
		t.Fatal(err)
	}
	source := "<p>Context</p><pre data-type=\"mermaid\"><code>flowchart TD\n A[&quot;A &amp; B&quot;] --&gt; B</code></pre>"
	body, err := json.Marshal(map[string]any{"project_id": project.ID, "kind": "page", "title": "Diagram", "content": source})
	if err != nil {
		t.Fatal(err)
	}
	var node store.Node
	if err = json.Unmarshal(call(t, h, "POST", "/api/nodes", string(body), 200).Body.Bytes(), &node); err != nil {
		t.Fatal(err)
	}
	if node.Content != source {
		t.Fatal("source changed on create")
	}
	path := fmt.Sprintf("/api/nodes/%d", node.ID)
	if err = json.Unmarshal(call(t, h, "GET", path, "", 200).Body.Bytes(), &node); err != nil {
		t.Fatal(err)
	}
	if node.Content != source {
		t.Fatal("source changed on read")
	}
	if err = json.Unmarshal(call(t, h, "PATCH", path, `{"version":1,"title":"Renamed"}`, 200).Body.Bytes(), &node); err != nil {
		t.Fatal(err)
	}
	if node.Content != source {
		t.Fatal("partial update changed source")
	}
	body, err = json.Marshal(map[string]any{"version": 2, "content": "<pre data-type=\"mermaid\"><code>sequenceDiagram\n Alice-&gt;&gt;Bob: Hello</code></pre>"})
	if err != nil {
		t.Fatal(err)
	}
	call(t, h, "PATCH", path, string(body), 200)
	if err = json.Unmarshal(call(t, h, "POST", path+"/restore", `{"version":3,"revision_version":1}`, 200).Body.Bytes(), &node); err != nil {
		t.Fatal(err)
	}
	if node.Content != source || node.Version != 4 {
		t.Fatal("restore did not preserve original source", node)
	}
	var revisions []store.Revision
	if err = json.Unmarshal(call(t, h, "GET", path+"/revisions", "", 200).Body.Bytes(), &revisions); err != nil {
		t.Fatal(err)
	}
	if len(revisions) != 4 || revisions[0].Content != source || revisions[3].Content != source {
		t.Fatal("source history changed")
	}
}
