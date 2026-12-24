// Package config resolves the paths crow-core works on. Every path comes from here, so
// core can move to another host by changing the config file, not the code.
package config

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"gopkg.in/yaml.v3"
)

// Config holds the paths core reads and writes.
type Config struct {
	Home      string `json:"home" yaml:"-"`              // CROW_HOME, holds local/
	Missions  string `json:"missions" yaml:"missions"`   // root of missions/<id>/
	Store     string `json:"store" yaml:"store"`         // SQLite store, a view rebuilt from the event logs
	Asks      string `json:"asks" yaml:"asks"`           // asks/<id>/ of crow ask (item_348)
	Kinds     string `json:"kinds" yaml:"kinds"`         // shipped kind files
	Overrides string `json:"overrides" yaml:"overrides"` // private kind overrides, same file names
	Projects  string `json:"projects" yaml:"projects"`   // project registry (local/projects.yaml)
	Prefs     string `json:"prefs" yaml:"prefs"`         // owner prefs for briefs, filtered by kind
	Engine    string `json:"engine" yaml:"-"`            // CROW_ENGINE, holds bin/ (crow-runs stop)
	Serve     Serve  `json:"serve" yaml:"serve"`         // crow-core serve
	Push      Push   `json:"push" yaml:"push"`           // phone notices (item_178)
	// AskCompact compacts a session that waits long on an open ask (item_470).
	AskCompact AskCompact `json:"ask_compact" yaml:"ask_compact"`
	Butler     Butler     `json:"butler" yaml:"butler"`
	File       string     `json:"file" yaml:"-"` // config file read, empty when none
}

// Serve configures the HTTP service. Listen is the loopback TCP port tailscale serve
// proxies to: every request on it must carry the owner's tailnet login. Socket is the
// unix socket local clients use without that header. Owner defaults to the login of
// this node in `tailscale status` when empty.
type Serve struct {
	Listen string `json:"listen" yaml:"listen"`
	Socket string `json:"socket" yaml:"socket"`
	Nest   string `json:"nest" yaml:"nest"` // built Nest app served at /
	Owner  string `json:"owner_login" yaml:"owner_login"`
	// TTL is how often each external section is refreshed while a client reads it,
	// keyed by section name ("120s"). Missing names keep DefaultTTL.
	TTL map[string]time.Duration `json:"ttl" yaml:"ttl"`
}

// Push configures the phone notices. Web Push needs no setup here beyond Contact; ntfy is
// on once NtfyServer and NtfyTopic are set.
type Push struct {
	Off        bool   `json:"off" yaml:"off"`
	NtfyServer string `json:"ntfy_server" yaml:"ntfy_server"`
	NtfyTopic  string `json:"ntfy_topic" yaml:"ntfy_topic"`
	NtfyToken  string `json:"-" yaml:"ntfy_token"`
	Contact    string `json:"contact" yaml:"contact"`   // VAPID subject, mailto: or https:
	NestURL    string `json:"nest_url" yaml:"nest_url"` // public Nest URL for the ntfy tap link
}

// AskCompact holds the long-wait compaction thresholds: an ask open past After on a
// session whose context holds at least MinTokens gets one /compact while its cache is hot.
type AskCompact struct {
	Off       bool          `json:"off" yaml:"off"`
	After     time.Duration `json:"after" yaml:"after"`
	MinTokens int           `json:"min_tokens" yaml:"min_tokens"`
}

// Butler configures the butler chat. Effort is claude's --effort level; empty keeps the
// account's own default (item_540).
type Butler struct {
	Effort string `json:"effort,omitempty" yaml:"effort"`
}

// Efforts are the levels claude --effort takes.
var Efforts = []string{"low", "medium", "high", "xhigh", "max"}

// DefaultAskCompact is 45 minutes and 60k tokens: inside a 1h cache, past a quick answer.
var DefaultAskCompact = AskCompact{After: 45 * time.Minute, MinTokens: 60_000}

// DefaultTTL is the refresh period of each external section while a client reads it, tuned
// against the measured script cost (item_375). Runs and sessions stay under 30 s old; a watched
// file refreshes them sooner. Periods of a minute and more double on battery.
var DefaultTTL = map[string]time.Duration{
	"sessions":  20 * time.Second,
	"dispatch":  20 * time.Second, // crow-runs json costs ~5 CPU s
	"prompts":   20 * time.Second, // its files are watched (item_332)
	"accounts":  120 * time.Second,
	"plan":      300 * time.Second,
	"jobs":      30 * time.Second,
	"usage":     300 * time.Second,
	"today":     120 * time.Second,
	"mrs":       120 * time.Second,
	"checks":    300 * time.Second,
	"projects":  300 * time.Second,
	"portfolio": 300 * time.Second,
	"ready":     300 * time.Second,
	"reports":   60 * time.Second,
	"children":  60 * time.Second,
}

// DefaultListen is the loopback address of the service.
const DefaultListen = "127.0.0.1:8787"

// Load builds the config from the environment: defaults from CROW_HOME and CROW_ENGINE,
// then the YAML file at CROW_CORE_CONFIG (default $CROW_HOME/local/core.yaml) when it
// exists. Relative paths in the file are relative to CROW_HOME.
func Load(getenv func(string) string) (Config, error) {
	home := getenv("CROW_HOME")
	if home == "" {
		return Config{}, errors.New("CROW_HOME is not set (run crow-core through `crow core`)")
	}
	state := filepath.Join(home, "local", "state", "missions")
	c := Config{
		Home:       home,
		Missions:   state,
		Store:      filepath.Join(state, "core.db"),
		Asks:       filepath.Join(home, "local", "state", "asks"),
		Overrides:  filepath.Join(home, "local", "kinds"),
		Projects:   filepath.Join(home, "local", "projects.yaml"),
		Prefs:      filepath.Join(home, "local", "mission-prefs.yaml"),
		Serve:      Serve{Listen: DefaultListen, Socket: filepath.Join(home, "local", "state", "core.sock"), TTL: maps.Clone(DefaultTTL)},
		AskCompact: DefaultAskCompact,
	}
	if engine := getenv("CROW_ENGINE"); engine != "" {
		c.Engine = engine
		c.Kinds = filepath.Join(engine, "share", "kinds")
		c.Serve.Nest = filepath.Join(engine, "tools", "nest", "dist")
	}
	file := getenv("CROW_CORE_CONFIG")
	if file == "" {
		file = filepath.Join(home, "local", "core.yaml")
	}
	b, err := os.ReadFile(file)
	switch {
	case errors.Is(err, os.ErrNotExist):
		return c, nil
	case err != nil:
		return Config{}, err
	}
	var f Config
	dec := yaml.NewDecoder(bytes.NewReader(b))
	dec.KnownFields(true)
	if err := dec.Decode(&f); err != nil && !errors.Is(err, io.EOF) {
		return Config{}, fmt.Errorf("%s: %w", file, err)
	}
	for _, p := range []struct {
		dst *string
		v   string
	}{
		{&c.Missions, f.Missions}, {&c.Store, f.Store}, {&c.Asks, f.Asks}, {&c.Kinds, f.Kinds}, {&c.Overrides, f.Overrides}, {&c.Projects, f.Projects}, {&c.Prefs, f.Prefs},
		{&c.Serve.Socket, f.Serve.Socket}, {&c.Serve.Nest, f.Serve.Nest},
	} {
		if p.v == "" {
			continue
		}
		if !filepath.IsAbs(p.v) {
			p.v = filepath.Join(home, p.v)
		}
		*p.dst = p.v
	}
	if f.Serve.Listen != "" {
		c.Serve.Listen = f.Serve.Listen
	}
	c.Serve.Owner = f.Serve.Owner
	for k, v := range f.Serve.TTL {
		if _, ok := DefaultTTL[k]; !ok {
			return Config{}, fmt.Errorf("%s: serve.ttl: no section %q", file, k)
		}
		if v <= 0 {
			return Config{}, fmt.Errorf("%s: serve.ttl.%s must be positive", file, k)
		}
		c.Serve.TTL[k] = v
	}
	c.AskCompact.Off = f.AskCompact.Off
	if f.AskCompact.After < 0 || f.AskCompact.MinTokens < 0 {
		return Config{}, fmt.Errorf("%s: ask_compact: after and min_tokens must not be negative", file)
	}
	if f.AskCompact.After > 0 {
		c.AskCompact.After = f.AskCompact.After
	}
	if f.AskCompact.MinTokens > 0 {
		c.AskCompact.MinTokens = f.AskCompact.MinTokens
	}
	if e := f.Butler.Effort; e != "" && !slices.Contains(Efforts, e) {
		return Config{}, fmt.Errorf("%s: butler.effort: %q is not one of %s", file, e, strings.Join(Efforts, ", "))
	}
	c.Butler = f.Butler
	c.File = file
	return c, nil
}
