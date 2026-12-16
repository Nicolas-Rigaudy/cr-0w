// Package notify builds the reply part of a phone push for an inbox row (item_316).
// Delivery (keys, subscriptions, sending) is item_178; it calls Reply for each row.
package notify

import (
	"regexp"

	"crow-core/contract"
)

// Reply is the part of a push payload the Nest service worker turns into answer
// buttons (tools/nest/public/sw-reply.js). Hard false is the only state that shows
// them; any other state shows Open only.
type Reply struct {
	Item    string   `json:"item"`
	Mission string   `json:"mission"`
	Version int      `json:"version"`
	Verbs   []string `json:"verbs"`
	Hard    bool     `json:"hard"`
}

// replyVerbs are the verbs the service worker can answer without Nest.
var replyVerbs = map[string]bool{"approve": true, "go": true, "ok": true, "answer": true, "msg": true}

// missionSources are the row sources answered through POST /api/missions/{id}/answer.
var missionSources = map[string]bool{"plan": true, "report": true, "mockup": true, "questions": true}

// hardWords marks an action the owner approves by hand every time: push, merge, MR or PR,
// mail, Teams, int or prod infra.
var hardWords = regexp.MustCompile(`(?i)\b(push(es|ed|ing)?|merg(e|es|ed|ing)|mr|mrs|pr|prs|merge request|pull request|mails?|e-?mails?|teams|int|prod|production)\b`)

// ReplyOf returns the reply part for row it. scope is the project scope from the
// registry ("work" or "personal"); text is any text the owner reads before answering.
// Hard: an approval outside the personal scope, a hard word in the ask or text, a row
// that is not an open mission row, or a row with no reply verb.
func ReplyOf(it contract.InboxItem, scope, text string) Reply {
	r := Reply{Item: it.ID, Mission: it.Mission, Version: it.Version, Hard: true}
	for _, v := range it.Verbs {
		if replyVerbs[v] {
			r.Verbs = append(r.Verbs, v)
		}
	}
	switch {
	case it.State != "open", !missionSources[it.Source], it.Mission == "", it.Version < 1, len(r.Verbs) == 0:
	case scope != "personal" && it.Type == "approval":
	case hardWords.MatchString(it.Ask), hardWords.MatchString(text):
	default:
		r.Hard = false
	}
	if r.Hard {
		r.Verbs = nil
	}
	return r
}
