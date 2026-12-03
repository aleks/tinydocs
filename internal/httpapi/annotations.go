package httpapi

import (
	"net/http"
	"strconv"

	"github.com/aleks/tinydocs/internal/store"
)

func (a *server) annotationRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/annotations", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		in := store.ListAnnotationsInput{Status: q.Get("status")}
		for key, dest := range map[string]**int64{"node_id": &in.NodeID, "project_id": &in.ProjectID} {
			if q.Has(key) {
				v, e := strconv.ParseInt(q.Get(key), 10, 64)
				if e != nil || v < 1 {
					respond(w, nil, store.ErrInvalid)
					return
				}
				*dest = &v
			}
		}
		if q.Has("limit") {
			v, e := strconv.Atoi(q.Get("limit"))
			if e != nil || v < 1 || v > 100 {
				respond(w, nil, store.ErrInvalid)
				return
			}
			in.Limit = v
		}
		if q.Has("after_id") {
			v, e := strconv.ParseInt(q.Get("after_id"), 10, 64)
			if e != nil || v < 0 {
				respond(w, nil, store.ErrInvalid)
				return
			}
			in.AfterID = v
		}
		v, e := a.store.ListAnnotations(r.Context(), in)
		respond(w, v, e)
	})
	mux.HandleFunc("POST /api/annotations", func(w http.ResponseWriter, r *http.Request) {
		var in store.CreateAnnotationInput
		if e := decode(w, r, &in); e != nil {
			respond(w, nil, e)
			return
		}
		v, e := a.store.CreateAnnotation(r.Context(), in)
		respond(w, v, e)
	})
	mux.HandleFunc("GET /api/annotations/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, e := parseID(r)
		if e != nil {
			respond(w, nil, e)
			return
		}
		v, e := a.store.Annotation(r.Context(), id)
		respond(w, v, e)
	})
	mux.HandleFunc("PATCH /api/annotations/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, e := parseID(r)
		if e != nil {
			respond(w, nil, e)
			return
		}
		var in struct {
			Version int64   `json:"version"`
			Body    *string `json:"body,omitempty"`
			Status  *string `json:"status,omitempty"`
		}
		if e = decode(w, r, &in); e != nil {
			respond(w, nil, e)
			return
		}
		v, e := a.store.UpdateAnnotation(r.Context(), store.UpdateAnnotationInput{ID: id, Version: in.Version, Body: in.Body, Status: in.Status})
		respond(w, v, e)
	})
	mux.HandleFunc("DELETE /api/annotations/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, e := parseID(r)
		if e != nil {
			respond(w, nil, e)
			return
		}
		version, e := strconv.ParseInt(r.URL.Query().Get("version"), 10, 64)
		if e != nil || version < 1 || r.URL.Query().Get("confirm") != "true" {
			respond(w, nil, store.ErrInvalid)
			return
		}
		respond(w, map[string]bool{"ok": true}, a.store.DeleteAnnotation(r.Context(), id, version))
	})
}
