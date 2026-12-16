package contract

import (
	"os"
	"strings"
	"testing"
)

// The two blocks are real reports a strict decode refused (scrubbed copies).
func TestParseCrowBlockSlips(t *testing.T) {
	for _, tc := range []struct {
		file    string
		strict  string // the error the strict decode gave
		slip    string // one slip the lenient parse must name
		choices int    // choices of the first question
	}{
		{"slip-review.v1.md", "cannot unmarshal string", "bare path", 3},
		{"slip-report.v1.md", `unknown field "options"`, `"options" read as "choices"`, 2},
	} {
		md, err := os.ReadFile("testdata/" + tc.file)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := ExtractCrowBlock(md)
		j, _ := YAMLToJSON(body)
		var strict CrowBlock
		if err := Decode(j, &strict); err == nil || !strings.Contains(err.Error(), tc.strict) {
			t.Errorf("%s: strict decode gave %v, want %q", tc.file, err, tc.strict)
		}
		cb, slips, err := ParseCrowBlockWarn(md)
		if err != nil {
			t.Fatalf("%s: %v", tc.file, err)
		}
		if !strings.Contains(strings.Join(slips, "\n"), tc.slip) {
			t.Errorf("%s: slips %q, want one with %q", tc.file, slips, tc.slip)
		}
		if cb.Artifacts == nil || len(*cb.Artifacts) == 0 || !strings.HasPrefix((*cb.Artifacts)[0].Path, "outbox/") {
			t.Errorf("%s: artifacts %+v", tc.file, cb.Artifacts)
		}
		qs := *cb.Questions
		if qs[0].Choices == nil || len(*qs[0].Choices) != tc.choices {
			t.Fatalf("%s: q1 choices %+v", tc.file, qs[0].Choices)
		}
		c := (*qs[0].Choices)[0]
		if c.ID != "a" || c.Label == "" {
			t.Errorf("%s: first choice %+v", tc.file, c)
		}
		if _, err := ParseCrowBlock(md); err != nil {
			t.Errorf("%s: ParseCrowBlock: %v", tc.file, err)
		}
	}
}

func TestParseCrowBlockPublishNone(t *testing.T) {
	md, _ := os.ReadFile("testdata/slip-review.v1.md")
	cb, slips, err := ParseCrowBlockWarn(md)
	if err != nil {
		t.Fatal(err)
	}
	if cb.Publish != nil {
		t.Errorf("publish %+v, want none", cb.Publish)
	}
	if !strings.Contains(strings.Join(slips, "\n"), `publish: "none"`) {
		t.Errorf("slips %q", slips)
	}
}

func TestParseCrowBlockStaysStrict(t *testing.T) {
	head := "```crow\ncontract: 1\nmission: m\nkind: research\nphase: report\nversion: 1\nsummary: s\nconfidence: 50\nverdict: ready\n"
	for name, md := range map[string]string{
		"unknown top-level field": head + "colour: red\n```\n",
		"artifact as a number":    head + "artifacts:\n  - 3\n```\n",
		"publish as a number":     head + "publish: 3\n```\n",
	} {
		if _, _, err := ParseCrowBlockWarn([]byte(md)); err == nil {
			t.Errorf("%s accepted", name)
		}
	}
	md := head + "questions:\n  - id: q1\n    text: t\n    blocking: true\n    why: because\n    choices:\n      - id: x\n        label: X\n        colour: red\n```\n"
	cb, slips, err := ParseCrowBlockWarn([]byte(md))
	if err != nil {
		t.Fatal(err)
	}
	if len(slips) != 2 || (*(*cb.Questions)[0].Choices)[0].ID != "x" {
		t.Errorf("slips %q, block %+v", slips, cb)
	}
	clean := head + "```\n"
	if _, slips, err := ParseCrowBlockWarn([]byte(clean)); err != nil || slips != nil {
		t.Errorf("clean block: %q %v", slips, err)
	}
}

func TestParseQuestionsSlips(t *testing.T) {
	b := []byte(`{"contract":1,"mission":"m","version":1,"questions":[{"id":"q1","text":"t","blocking":false,"options":["yes","no"],"why":"x"}]}`)
	q, slips, err := ParseQuestions(b)
	if err != nil {
		t.Fatal(err)
	}
	if len(*q.Questions[0].Choices) != 2 || len(slips) != 4 {
		t.Errorf("questions %+v, slips %q", q, slips)
	}
}
