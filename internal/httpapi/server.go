// Package httpapi exposes the workspace API and the embedded application.
package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/aleks/tinydocs/internal/store"
)

type server struct{ store *store.Store }

func New(s *store.Store, assets fs.FS) http.Handler {
	a := &server{store: s}
	mux := http.NewServeMux()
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
		if r.Method != "GET" && r.Method != "HEAD" {
			if origin := r.Header.Get("Origin"); origin != "" {
				u, e := url.Parse(origin)
				if e != nil || u.Host != r.Host || (u.Scheme != "http" && u.Scheme != "https") {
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
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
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
		default:
			log.Printf("API error: %v", err)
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
	var n store.Node
	if e = decode(w, r, &n); e != nil {
		respond(w, nil, e)
		return
	}
	n.ID = id
	v, e := a.store.UpdateNode(r.Context(), n)
	respond(w, v, e)
}
