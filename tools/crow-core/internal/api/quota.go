package api

import (
	"bufio"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"crow-core/internal/ops"
)

// quotaWindow is the length of the short quota window of every account.
const quotaWindow = 5 * time.Hour

// Quota is GET /api/quota (item_297): per account, the 5h window going now and what was left
// of it over time.
type Quota struct {
	Version  string         `json:"version"`
	Accounts []QuotaAccount `json:"accounts"` // by name
}

// QuotaAccount is one account. Without ResetAt no window is known to be open: Start is then 5h ago.
type QuotaAccount struct {
	Account string        `json:"account"`
	Start   string        `json:"start"`              // RFC 3339
	ResetAt string        `json:"reset_at,omitempty"` // RFC 3339
	Samples []QuotaSample `json:"samples"`            // oldest first; a flat stretch keeps its two ends
}

// QuotaSample is one reading.
type QuotaSample struct {
	T    string  `json:"t"`    // RFC 3339
	Left float64 `json:"left"` // % of the 5h window left
}

func (s *Server) routeQuota(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/quota", s.quota)
}

func (s *Server) quota(w http.ResponseWriter, r *http.Request) {
	if s.o.StateDir == "" {
		fail(w, http.StatusServiceUnavailable, "no state dir: no quota samples")
		return
	}
	var resets map[string]time.Time
	if e := s.ext["plan"]; e != nil {
		m, _ := s.readExt(e).Data.(map[string]any)
		resets = ops.ReadPlan(m).Resets
	}
	rows, err := quotaOf(filepath.Join(s.o.StateDir, "limit-samples.jsonl"), resets, s.o.Now())
	if err != nil {
		fail(w, http.StatusInternalServerError, err.Error())
		return
	}
	out := Quota{Version: hash(rows), Accounts: rows}
	reply(w, r, out.Version, out)
}

// quotaOf reads the samples crow-usage keeps ({t: epoch, a: account, h5: % left}, any order) and
// cuts them to the window of each account. A line that does not read is skipped: crow-usage
// may be writing it.
func quotaOf(path string, resets map[string]time.Time, now time.Time) ([]QuotaAccount, error) {
	f, err := os.Open(path)
	if errors.Is(err, os.ErrNotExist) {
		return []QuotaAccount{}, nil
	}
	if err != nil {
		return nil, err
	}
	defer f.Close()
	type point struct {
		t    time.Time
		left float64
	}
	start := map[string]time.Time{}
	points := map[string][]point{}
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		var x struct {
			T  float64  `json:"t"`
			A  string   `json:"a"`
			H5 *float64 `json:"h5"`
		}
		if json.Unmarshal(sc.Bytes(), &x) != nil || x.A == "" || x.H5 == nil {
			continue
		}
		if _, ok := start[x.A]; !ok {
			start[x.A] = now.Add(-quotaWindow)
			if reset := resets[x.A]; reset.After(now) {
				start[x.A] = reset.Add(-quotaWindow)
			}
		}
		if t := time.UnixMilli(int64(x.T * 1000)); !t.Before(start[x.A]) && !t.After(now) {
			points[x.A] = append(points[x.A], point{t, *x.H5})
		}
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	out := []QuotaAccount{}
	for name, from := range start {
		ps := points[name]
		slices.SortStableFunc(ps, func(a, b point) int { return a.t.Compare(b.t) })
		row := QuotaAccount{Account: name, Start: from.Format(time.RFC3339), Samples: []QuotaSample{}}
		if reset := resets[name]; reset.After(now) {
			row.ResetAt = reset.Format(time.RFC3339)
		}
		for i, p := range ps {
			if i > 0 && i < len(ps)-1 && ps[i-1].left == p.left && ps[i+1].left == p.left {
				continue
			}
			row.Samples = append(row.Samples, QuotaSample{T: p.t.In(now.Location()).Format(time.RFC3339), Left: p.left})
		}
		out = append(out, row)
	}
	slices.SortFunc(out, func(a, b QuotaAccount) int { return strings.Compare(a.Account, b.Account) })
	return out, nil
}
