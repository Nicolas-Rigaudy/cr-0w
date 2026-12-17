package api

// Client errors (item_380): Nest posts a render throw or an uncaught error here, and core
// appends it to a JSONL under local/state, so a vanished page leaves a trace the hub can read.

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// ClientErrorsName is the client error log under StateDir.
const ClientErrorsName = "nest-client-errors.jsonl"

// Field caps keep one bad loop from filling the disk with stacks.
const (
	clientErrorsBody  = 16 << 10
	clientErrorsField = 4 << 10
	clientErrorsMax   = 1 << 20
)

// ClientError is one line of the client error log.
type ClientError struct {
	At      string `json:"at"`
	Kind    string `json:"kind"`
	Screen  string `json:"screen,omitempty"`
	Path    string `json:"path,omitempty"`
	Message string `json:"message"`
	Stack   string `json:"stack,omitempty"`
	Build   string `json:"build,omitempty"`
	Agent   string `json:"agent,omitempty"`
}

var clientErrorKinds = map[string]bool{"render": true, "error": true, "rejection": true}

var clientErrorsMu sync.Mutex

func (s *Server) routeClientErrors(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/client-errors", s.clientError)
}

func (s *Server) clientError(w http.ResponseWriter, r *http.Request) {
	var in ClientError
	if !decodeN(w, r, &in, false, clientErrorsBody) {
		return
	}
	if !clientErrorKinds[in.Kind] || strings.TrimSpace(in.Message) == "" {
		fail(w, http.StatusBadRequest, "kind (render, error, rejection) and message are required")
		return
	}
	if s.o.StateDir == "" {
		fail(w, http.StatusServiceUnavailable, "no state dir")
		return
	}
	in.At = s.o.Now().UTC().Format(time.RFC3339)
	for _, f := range []*string{&in.Screen, &in.Path, &in.Message, &in.Stack, &in.Build, &in.Agent} {
		if len(*f) > clientErrorsField {
			*f = (*f)[:clientErrorsField]
		}
	}
	if err := appendClientError(filepath.Join(s.o.StateDir, ClientErrorsName), in); err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// errClientErrorsFull refuses a line once the log passes clientErrorsMax.
var errClientErrorsFull = errors.New("client error log full")

func appendClientError(p string, ev ClientError) error {
	line, err := json.Marshal(ev)
	if err != nil {
		return err
	}
	clientErrorsMu.Lock()
	defer clientErrorsMu.Unlock()
	if fi, err := os.Stat(p); err == nil && fi.Size() > clientErrorsMax {
		return errClientErrorsFull
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	f, err := os.OpenFile(p, os.O_WRONLY|os.O_APPEND|os.O_CREATE, 0o600)
	if err != nil {
		return err
	}
	if _, err := f.Write(append(line, '\n')); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}
