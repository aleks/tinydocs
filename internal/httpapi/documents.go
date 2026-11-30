package httpapi

import (
	"net"
	"net/http"
	"strconv"

	"github.com/aleks/tinydocs/internal/store"
)

func (a *server) search(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	in := store.SearchInput{Query: q.Get("query")}
	if q.Has("project_id") {
		id, e := strconv.ParseInt(q.Get("project_id"), 10, 64)
		if e != nil || id < 1 {
			respond(w, nil, store.ErrInvalid)
			return
		}
		in.ProjectID = &id
	}
	if q.Has("limit") {
		limit, e := strconv.Atoi(q.Get("limit"))
		if e != nil || limit < 1 || limit > 100 {
			respond(w, nil, store.ErrInvalid)
			return
		}
		in.Limit = limit
	}
	v, e := a.store.Search(r.Context(), in)
	respond(w, v, e)
}

func (a *server) restore(w http.ResponseWriter, r *http.Request) {
	id, e := parseID(r)
	if e != nil {
		respond(w, nil, e)
		return
	}
	var in struct {
		Version         int64 `json:"version"`
		RevisionVersion int64 `json:"revision_version"`
	}
	if e = decode(w, r, &in); e != nil {
		respond(w, nil, e)
		return
	}
	v, e := a.store.RestoreNode(r.Context(), id, in.Version, in.RevisionVersion)
	respond(w, v, e)
}

// GuardHost rejects DNS rebinding when the listener is loopback-only. It is not
// authentication; nonlocal deployments still need an external security boundary.
func GuardHost(handler http.Handler, localOnly bool) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil {
			host = r.Host
		}
		if localOnly && host != "localhost" && !net.ParseIP(host).IsLoopback() {
			http.Error(w, "Host not allowed", http.StatusForbidden)
			return
		}
		handler.ServeHTTP(w, r)
	})
}
