package main

import (
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"crow-core/internal/hubfeed"
)

// newHubFeed builds the hub event feed (item_337) on local/state. CROW_HUB_HOURS sets the
// owner's work hours ("mon-fri 09:00-19:00", the default), CROW_HUB_PER_HOUR the message cap
// per rolling hour (default 12).
func newHubFeed(home string, getenv func(string) string) (hubfeed.Feed, error) {
	h, err := hubfeed.ParseHours(getenv("CROW_HUB_HOURS"))
	if err != nil {
		return hubfeed.Feed{}, fmt.Errorf("CROW_HUB_HOURS: %v", err)
	}
	per := 0
	if v := strings.TrimSpace(getenv("CROW_HUB_PER_HOUR")); v != "" {
		if per, err = strconv.Atoi(v); err != nil || per < 1 {
			return hubfeed.Feed{}, fmt.Errorf("CROW_HUB_PER_HOUR=%q: want a positive number", v)
		}
	}
	return hubfeed.Feed{StateDir: stateDir(home), Now: time.Now, Hours: h, PerHour: per,
		Resolve: hubfeed.CdxResolve, Send: hubfeed.CdxSend,
		HubPid:    hubfeed.HubPid(filepath.Join(home, "bin", "crow-talk")),
		OwnerSeen: hubfeed.HubActive(filepath.Join(home, "bin", "crow-hub-active"))}, nil
}

// hubFeedOff says whether CROW_HUB_FEED=0 turns the serve feed off.
func hubFeedOff(getenv func(string) string) bool {
	return strings.TrimSpace(getenv("CROW_HUB_FEED")) == "0"
}

// hubFeedCmd runs one feed pass: `crow-core hub-feed [--dry-run] [--json]`. --dry-run resolves
// the target and prints what would be sent without sending or saving.
func hubFeedCmd(home string, args []string, stdout io.Writer) error {
	asJSON, dry := false, false
	for _, a := range args {
		switch a {
		case "--json":
			asJSON = true
		case "--dry-run":
			dry = true
		default:
			return fmt.Errorf("hub-feed: unknown flag %s", a)
		}
	}
	f, err := newHubFeed(home, os.Getenv)
	if err != nil {
		return err
	}
	f.Standalone = true // a live serve with a supervisor stays the one consumer
	if dry {
		tmp, err := os.MkdirTemp("", "hub-feed-dry")
		if err != nil {
			return err
		}
		defer os.RemoveAll(tmp)
		if err := copyFeedState(f.StateDir, tmp); err != nil {
			return err
		}
		f.StateDir = tmp
		f.Send = func(session string, _ int, label, text string) error {
			fmt.Fprintf(stdout, "-> %s [%s] %s\n", session, label, text)
			return nil
		}
	}
	rep, err := f.Pass()
	if err != nil {
		return err
	}
	if asJSON {
		return printJSON(stdout, rep)
	}
	fmt.Fprintf(stdout, "queued %d, sent %d to %s, waiting %d", rep.Queued, len(rep.Sent), orNone(rep.Target), rep.Waiting)
	if rep.Held != "" {
		fmt.Fprintf(stdout, " (held: %s)", rep.Held)
	}
	fmt.Fprintln(stdout)
	return nil
}

// copyFeedState copies the feed's sources and state into a scratch dir for a dry run.
func copyFeedState(from, to string) error {
	for _, name := range []string{"runs-events.jsonl", "sweep-findings.jsonl", "child-events.jsonl", "child-reports.jsonl", "mrs.json", "hub-feed.json"} {
		b, err := os.ReadFile(from + "/" + name)
		if os.IsNotExist(err) {
			continue
		}
		if err != nil {
			return err
		}
		if err := os.WriteFile(to+"/"+name, b, 0o600); err != nil {
			return err
		}
	}
	return nil
}

// reportLine is Butler's one-line digest of a child report: the project and the report's first line.
func reportLine(e hubfeed.Event) string {
	text := e.Text
	if _, rest, ok := strings.Cut(text, ": "); ok && strings.HasPrefix(text, "Report from ") {
		text = rest
	}
	if i := strings.IndexByte(text, '\n'); i >= 0 {
		text = text[:i]
	}
	text = strings.TrimSpace(text)
	if r := []rune(text); len(r) > 140 {
		text = string(r[:139]) + "…"
	}
	who := e.Project
	if who == "" {
		who = "A child session"
	}
	return who + " reported: " + text
}
