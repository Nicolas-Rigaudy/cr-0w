package mission

// Follow-ups as inbox rows (item_238, kind followup of item_223).
//
// bin/crow-pending inbox prints the waiting items of the Open Threads note and the pending
// files as JSON rows, most overdue first. Each is an open inbox row of kind, type and source
// followup with no verb: the owner settles one by editing its source line. The rows keep
// that order after the other rows. Nest lists them under Waiting on others, never in To answer.

import (
	"encoding/json"
	"fmt"
	"hash/fnv"
	"strconv"
	"strings"
	"time"

	"crow-core/contract"
)

// FollowupPrefix starts the inbox row id of a follow-up.
const FollowupPrefix = "followup:"

// pendingRow is one row of `crow-pending inbox`.
type pendingRow struct {
	ID          string  `json:"id"`
	Kind        string  `json:"kind"`
	Project     string  `json:"project"`
	Who         string  `json:"who"`
	Ask         string  `json:"ask"`
	Expected    *string `json:"expected"`
	Due         *string `json:"due"`
	OverdueDays *int    `json:"overdue_days"`
	Since       string  `json:"since"`
	Origin      struct {
		Source string `json:"source"`
		Line   int    `json:"line"`
	} `json:"origin"`
	Answer string `json:"answer"`
}

// followupRaw is the output of Env.Followups, or nil without a source or on its error.
func (env Env) followupRaw() []byte {
	if env.Followups == nil {
		return nil
	}
	b, err := env.Followups()
	if err != nil {
		return nil
	}
	return b
}

// FollowupStamp changes when the follow-up rows change.
func (env Env) FollowupStamp() string {
	b := env.followupRaw()
	if len(b) == 0 {
		return ""
	}
	h := fnv.New64a()
	h.Write(b)
	return strconv.FormatUint(h.Sum64(), 16)
}

// followupRows maps the rows of `crow-pending inbox`, in its order. Rows without an id or
// another kind are skipped; unreadable output gives no rows.
func (env Env) followupRows() []contract.InboxItem {
	out := []contract.InboxItem{}
	b := env.followupRaw()
	if len(b) == 0 {
		return out
	}
	var rows []pendingRow
	if err := json.Unmarshal(b, &rows); err != nil {
		return out
	}
	for _, r := range rows {
		if !strings.HasPrefix(r.ID, FollowupPrefix) || r.Kind != "followup" {
			continue
		}
		out = append(out, r.row())
	}
	return out
}

func (r pendingRow) row() contract.InboxItem {
	ask := oneLine(r.Ask)
	if who := oneLine(r.Who); who != "" {
		ask = who + ": " + ask
	}
	if rs := []rune(ask); len(rs) > askMax {
		ask = string(rs[:askMax-1]) + "…"
	}
	if ask == "" {
		ask = r.ID
	}
	created := r.Since
	if t, err := time.ParseInLocation(time.DateOnly, r.Since, time.Local); err == nil {
		created = t.Format(time.RFC3339)
	}
	origin := r.Origin.Source
	if r.Origin.Line > 0 {
		origin += ":" + strconv.Itoa(r.Origin.Line)
	}
	return contract.InboxItem{ID: r.ID, Kind: "followup", Project: r.Project, Type: "followup",
		Source: "followup", Ask: ask, Verbs: []string{}, Artifacts: []string{}, State: "open", Created: created,
		Followup: &contract.Followup{Who: oneLine(r.Who), Expected: r.Expected, Due: r.Due,
			OverdueDays: r.OverdueDays, Since: r.Since, Origin: origin, Answer: r.Answer}}
}

// followupDetail is the detail of a follow-up row: who, what is expected, the due date and
// where the line lives.
func followupDetail(d ItemDetail) ItemDetail {
	f := d.Item.Followup
	if f == nil {
		return d
	}
	parts := []string{"Waiting on " + orWord(f.Who, "someone")}
	if f.Expected != nil && *f.Expected != "" {
		parts = append(parts, "expected: "+*f.Expected)
	}
	if f.Due != nil && *f.Due != "" {
		due := "due " + *f.Due
		if f.OverdueDays != nil && *f.OverdueDays > 0 {
			due += fmt.Sprintf(", %d days late", *f.OverdueDays)
		}
		parts = append(parts, due)
	}
	if f.Since != "" {
		parts = append(parts, "since "+f.Since)
	}
	d.Summary = strings.Join(parts, "; ") + ". Source " + f.Origin + "; " + orWord(f.Answer, "edit or remove the source line") + "."
	d.Path = f.Origin
	return d
}

func orWord(s, def string) string {
	if s = oneLine(s); s != "" {
		return s
	}
	return def
}

// settledBySource refuses an answer or hide on a follow-up row.
func settledBySource(it contract.InboxItem) error {
	origin := "its source"
	if it.Followup != nil && it.Followup.Origin != "" {
		origin = it.Followup.Origin
	}
	return failf(ErrInvalid, "%s is a follow-up: edit or remove its line in %s", it.ID, origin)
}
