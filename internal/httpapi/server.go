// Package httpapi exposes the workspace API and the embedded application.
package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/aleks/tinydocs/docs"
	"github.com/aleks/tinydocs/internal/buildinfo"
	"github.com/aleks/tinydocs/internal/mcpserver"
	"github.com/aleks/tinydocs/internal/store"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

type server struct{ store *store.Store }

func New(s *store.Store, assets fs.FS) http.Handler {
	a := &server{store: s}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/version", func(w http.ResponseWriter, r *http.Request) { respond(w, buildinfo.Current(), nil) })
	mux.HandleFunc("GET /api/openapi.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(docs.OpenAPI)
	})
	mux.HandleFunc("GET /api/projects/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, e := parseID(r)
		if e != nil {
			respond(w, nil, e)
			return
		}
		v, e := s.Project(r.Context(), id)
		respond(w, v, e)
	})
	mux.HandleFunc("GET /api/nodes/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, e := parseID(r)
		if e != nil {
			respond(w, nil, e)
			return
		}
		v, e := s.Document(r.Context(), id)
		respond(w, v, e)
	})
	mux.HandleFunc("GET /api/search", a.search)
	a.annotationRoutes(mux)
	mux.HandleFunc("POST /api/nodes/{id}/restore", a.restore)
	mux.HandleFunc("POST /api/nodes/{id}/move", func(w http.ResponseWriter, r *http.Request) {
		id, e := parseID(r)
		if e != nil {
			respond(w, nil, e)
			return
		}
		var in store.MoveNodeInput
		if e = decode(w, r, &in); e != nil {
			respond(w, nil, e)
			return
		}
		in.ID = id
		v, e := s.MoveNode(r.Context(), in)
		respond(w, v, e)
	})
	protocol := mcpserver.New(s)
	mux.Handle("/mcp", mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return protocol }, &mcp.StreamableHTTPOptions{Stateless: true, JSONResponse: true, MaxRequestBodyBytes: 2_000_000}))
	mux.HandleFunc("GET /api/workspace", func(w http.ResponseWriter, r *http.Request) { v, e := s.Workspace(r.Context()); respond(w, v, e) })
	mux.HandleFunc("POST /api/projects", a.createProject)
	mux.HandleFunc("PATCH /api/projects/{id}", a.renameProject)
	mux.HandleFunc("DELETE /api/projects/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, e := parseID(r)
		if e != nil {
			respond(w, nil, e)
			return
		}
		respond(w, map[string]bool{"ok": true}, s.DeleteProject(r.Context(), id))
	})
	mux.HandleFunc("POST /api/nodes", a.createNode)
	mux.HandleFunc("PATCH /api/nodes/{id}", a.updateNode)
	mux.HandleFunc("DELETE /api/nodes/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, e := parseID(r)
		if e != nil {
			respond(w, nil, e)
			return
		}
		v, e := strconv.ParseInt(r.URL.Query().Get("version"), 10, 64)
		if e != nil || v < 1 {
			respond(w, nil, store.ErrInvalid)
			return
		}
		respond(w, map[string]bool{"ok": true}, s.DeleteNode(r.Context(), id, v))
	})
	mux.HandleFunc("GET /api/nodes/{id}/revisions", func(w http.ResponseWriter, r *http.Request) {
		id, e := parseID(r)
		if e != nil {
			respond(w, nil, e)
			return
		}
		v, e := s.Revisions(r.Context(), id)
		respond(w, v, e)
	})
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "API route not found", http.StatusNotFound)
	})
	mux.Handle("/", http.FileServer(http.FS(assets)))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		w.Header().Set("X-Frame-Options", "DENY")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Cache-Control", "no-store")
		}
		if (r.Method != "GET" && r.Method != "HEAD") || r.URL.Path == "/mcp" {
			if origin := r.Header.Get("Origin"); origin != "" {
				u, e := url.Parse(origin)
				scheme := "http"
				if r.TLS != nil {
					scheme = "https"
				}
				if e != nil || u.Host != r.Host || u.Scheme != scheme || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" {
					http.Error(w, "cross-origin write rejected", http.StatusForbidden)
					return
				}
			}
			if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
				http.Error(w, "cross-site write rejected", http.StatusForbidden)
				return
			}
		}
		mux.ServeHTTP(w, r)
	})
}

func parseID(r *http.Request) (int64, error) {
	id, e := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if e != nil || id < 1 {
		return 0, store.ErrInvalid
	}
	return id, nil
}

func decode(w http.ResponseWriter, r *http.Request, v any) error {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		return store.ErrInvalid
	}
	r.Body = http.MaxBytesReader(w, r.Body, 2_000_000)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil {
		return store.ErrInvalid
	}
	if err := d.Decode(new(any)); !errors.Is(err, io.EOF) {
		return store.ErrInvalid
	}
	return nil
}

func respond(w http.ResponseWriter, v any, err error) {
	w.Header().Set("Content-Type", "application/json")
	if err != nil {
		status := http.StatusInternalServerError
		message := "An internal error occurred"
		switch {
		case errors.Is(err, store.ErrInvalid):
			status = http.StatusBadRequest
			message = err.Error()
		case errors.Is(err, store.ErrNotFound):
			status = http.StatusNotFound
			message = err.Error()
		case errors.Is(err, store.ErrConflict), errors.Is(err, store.ErrNotEmpty):
			status = http.StatusConflict
			message = err.Error()
		case errors.Is(err, context.DeadlineExceeded), errors.Is(err, context.Canceled):
			status = http.StatusServiceUnavailable
			message = "operation unavailable; read to reconcile before a new write"
		default:
			log.Printf("API error: %v", err)
			var coded interface{ Code() int }
			if errors.As(err, &coded) && (coded.Code()&255 == 5 || coded.Code()&255 == 6) {
				status = http.StatusServiceUnavailable
				message = "database busy; read to reconcile before a new write"
			}
		}
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": message})
		return
	}
	_ = json.NewEncoder(w).Encode(v)
}

func (a *server) createProject(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if e := decode(w, r, &body); e != nil {
		respond(w, nil, e)
		return
	}
	p, e := a.store.CreateProject(r.Context(), body.Name)
	respond(w, p, e)
}
func (a *server) renameProject(w http.ResponseWriter, r *http.Request) {
	id, e := parseID(r)
	if e != nil {
		respond(w, nil, e)
		return
	}
	var body struct {
		Name string `json:"name"`
	}
	if e = decode(w, r, &body); e != nil {
		respond(w, nil, e)
		return
	}
	respond(w, map[string]bool{"ok": true}, a.store.RenameProject(r.Context(), id, body.Name))
}
func (a *server) createNode(w http.ResponseWriter, r *http.Request) {
	var n store.Node
	if e := decode(w, r, &n); e != nil {
		respond(w, nil, e)
		return
	}
	v, e := a.store.CreateNode(r.Context(), n)
	respond(w, v, e)
}
func (a *server) updateNode(w http.ResponseWriter, r *http.Request) {
	id, e := parseID(r)
	if e != nil {
		respond(w, nil, e)
		return
	}
	var n struct {
		Version   int64           `json:"version"`
		Title     *string         `json:"title"`
		Content   *string         `json:"content"`
		ParentID  json.RawMessage `json:"parent_id"`
		ProjectID *int64          `json:"project_id"`
		Kind      *string         `json:"kind"`
		ID        int64           `json:"id"`
		UpdatedAt string          `json:"updated_at"`
		Position  *int64          `json:"position"`
	}
	if e = decode(w, r, &n); e != nil {
		respond(w, nil, e)
		return
	}
	patch := store.NodePatch{Version: n.Version, Title: n.Title, Content: n.Content, ProjectID: n.ProjectID, Kind: n.Kind}
	if n.ParentID != nil {
		if string(n.ParentID) == "null" {
			patch.MoveToRoot = true
		} else {
			var parent int64
			if e = json.Unmarshal(n.ParentID, &parent); e != nil || parent < 1 {
				respond(w, nil, store.ErrInvalid)
				return
			}
			patch.ParentID = &parent
		}
	}
	v, e := a.store.PatchNode(r.Context(), id, patch)
	respond(w, v, e)
}
