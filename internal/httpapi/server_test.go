package httpapi

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/aleks/tinydocs/internal/store"
)

func testHandler(t *testing.T) http.Handler {
	t.Helper()
	s, e := store.Open(filepath.Join(t.TempDir(), "api.db"))
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() { _ = s.Close() })
	return New(s, fstest.MapFS{"index.html": {Data: []byte("<html>TinyDocs</html>")}})
}
func call(t *testing.T, h http.Handler, method, path, body string, status int) *httptest.ResponseRecorder {
	t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		r.Header.Set("Content-Type", "application/json")
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != status {
		t.Fatalf("%s %s: got %d expected %d: %s", method, path, w.Code, status, w.Body.String())
	}
	return w
}

func TestAPILifecycle(t *testing.T) {
	h := testHandler(t)
	w := call(t, h, "GET", "/api/workspace", "", 200)
	if !strings.Contains(w.Body.String(), `"nodes":[]`) {
		t.Fatal(w.Body.String())
	}
	w = call(t, h, "POST", "/api/projects", `{"name":"Engineering"}`, 200)
	var p store.Project
	if e := json.Unmarshal(w.Body.Bytes(), &p); e != nil {
		t.Fatal(e)
	}
	w = call(t, h, "POST", "/api/nodes", fmt.Sprintf(`{"project_id":%d,"parent_id":null,"kind":"page","title":"Welcome","content":"<p>Hello</p>"}`, p.ID), 200)
	var n store.Node
	if e := json.Unmarshal(w.Body.Bytes(), &n); e != nil {
		t.Fatal(e)
	}
	n.Content = "<p>Updated</p>"
	body, _ := json.Marshal(n)
	path := fmt.Sprintf("/api/nodes/%d", n.ID)
	call(t, h, "PATCH", path, string(body), 200)
	call(t, h, "PATCH", path, string(body), 409)
	call(t, h, "GET", path+"/revisions", "", 200)
	call(t, h, "DELETE", fmt.Sprintf("/api/projects/%d", p.ID), "", 409)
	call(t, h, "DELETE", path+"?version=1", "", 409)
	call(t, h, "DELETE", path+"?version=2", "", 200)
	call(t, h, "GET", path+"/revisions", "", 404)
	call(t, h, "DELETE", fmt.Sprintf("/api/projects/%d", p.ID), "", 200)
	call(t, h, "GET", "/", "", 200)
	call(t, h, "GET", "/api/missing", "", 404)
}

func TestAPIRejectsBadInputAndCrossOrigin(t *testing.T) {
	h := testHandler(t)
	for _, body := range []string{`{"name":""}`, `{"name":"x","unknown":1}`, `{"name":"x"} {}`, `{`} {
		call(t, h, "POST", "/api/projects", body, 400)
	}
	call(t, h, "PATCH", "/api/nodes/invalid", `{}`, 400)
	call(t, h, "DELETE", "/api/nodes/1?version=no", "", 400)
	for _, headers := range []map[string]string{{"Origin": "https://evil.example"}, {"Sec-Fetch-Site": "cross-site"}} {
		r := httptest.NewRequest("POST", "http://localhost/api/projects", strings.NewReader(`{"name":"No"}`))
		r.Header.Set("Content-Type", "application/json")
		for k, v := range headers {
			r.Header.Set(k, v)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 403 {
			t.Fatalf("cross-origin code=%d", w.Code)
		}
	}
	r := httptest.NewRequest("POST", "/api/projects", strings.NewReader(`{"name":"No"}`))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 400 {
		t.Fatalf("missing content type code=%d", w.Code)
	}
	w = call(t, h, "GET", "/api/workspace", "", 200)
	if w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatal("missing security headers")
	}
}
