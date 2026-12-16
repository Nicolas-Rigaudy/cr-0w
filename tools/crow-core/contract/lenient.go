package contract

import (
	"encoding/json"
	"fmt"
	"sort"
)

// Runs write crow blocks by hand and slip on shapes a reader still understands: an
// artifact as a bare path, choices as bare labels, "options" for "choices", publish:
// none. Normalize fixes those shapes in the generic document before the strict decode
// and names each fix as a slip, so the report keeps its place in the flow. Anything else
// (an unknown top-level field, a wrong type) stays a hard error.

var questionKeys = map[string]bool{"id": true, "text": true, "blocking": true, "choices": true, "default": true, "recommended": true}
var choiceKeys = map[string]bool{"id": true, "label": true, "note": true, "preview": true}

// ParseCrowBlockWarn extracts and decodes the crow block of a version file. Slips are
// the shapes it fixed on the way; err is a block that still does not decode.
func ParseCrowBlockWarn(md []byte) (*CrowBlock, []string, error) {
	body, err := ExtractCrowBlock(md)
	if err != nil {
		return nil, nil, err
	}
	j, err := YAMLToJSON(body)
	if err != nil {
		return nil, nil, err
	}
	j, slips, err := normalize(j, normalizeBlock)
	if err != nil {
		return nil, slips, err
	}
	var cb CrowBlock
	if err := Decode(j, &cb); err != nil {
		return nil, slips, err
	}
	return &cb, slips, nil
}

// ParseQuestions decodes outbox/questions.json with the same question fixes as a block.
func ParseQuestions(b []byte) (*Questions, []string, error) {
	j, slips, err := normalize(b, func(doc map[string]any) []string {
		return normalizeQuestions(doc["questions"])
	})
	if err != nil {
		return nil, slips, err
	}
	q := &Questions{}
	if err := Decode(j, q); err != nil {
		return nil, slips, err
	}
	return q, slips, nil
}

// normalize applies fix to a JSON object document. A document that is not an object is
// returned as is, so the strict decode reports it.
func normalize(j []byte, fix func(map[string]any) []string) ([]byte, []string, error) {
	var doc map[string]any
	if json.Unmarshal(j, &doc) != nil || doc == nil {
		return j, nil, nil
	}
	slips := fix(doc)
	if len(slips) == 0 {
		return j, nil, nil
	}
	out, err := json.Marshal(doc)
	return out, slips, err
}

func normalizeBlock(doc map[string]any) []string {
	var slips []string
	if list, ok := doc["artifacts"].([]any); ok {
		for i, a := range list {
			if s, ok := a.(string); ok {
				list[i] = map[string]any{"path": s}
				slips = append(slips, fmt.Sprintf("artifacts[%d]: bare path %q read as {path: %q}", i, s, s))
			}
		}
	}
	switch p := doc["publish"].(type) {
	case string:
		delete(doc, "publish")
		slips = append(slips, fmt.Sprintf("publish: %q read as no publish", p))
	case nil:
		if _, ok := doc["publish"]; ok {
			delete(doc, "publish")
			slips = append(slips, "publish: null read as no publish")
		}
	case map[string]any:
		doc["publish"] = []any{p}
		slips = append(slips, "publish: one object read as a list of one")
	}
	return append(slips, normalizeQuestions(doc["questions"])...)
}

func normalizeQuestions(v any) []string {
	list, ok := v.([]any)
	if !ok {
		return nil
	}
	var slips []string
	for i, x := range list {
		q, ok := x.(map[string]any)
		if !ok {
			continue
		}
		at := fmt.Sprintf("questions[%d]", i)
		if id, ok := q["id"].(string); ok {
			at = "question " + id
		}
		renamed := false
		if opts, ok := q["options"]; ok {
			if _, has := q["choices"]; !has {
				q["choices"] = opts
				renamed = true
				slips = append(slips, at+`: "options" read as "choices"`)
			}
		}
		for _, k := range sortedKeys(q) {
			if !questionKeys[k] {
				delete(q, k)
				if k != "options" || !renamed {
					slips = append(slips, fmt.Sprintf("%s: unknown field %q ignored", at, k))
				}
			}
		}
		choices, ok := q["choices"].([]any)
		if !ok {
			continue
		}
		for j, c := range choices {
			switch c := c.(type) {
			case string:
				id := choiceLetter(j)
				choices[j] = map[string]any{"id": id, "label": c}
				slips = append(slips, fmt.Sprintf("%s: choice %q read as {id: %s, label: %q}", at, c, id, c))
			case map[string]any:
				for _, k := range sortedKeys(c) {
					if !choiceKeys[k] {
						delete(c, k)
						slips = append(slips, fmt.Sprintf("%s: choice %d: unknown field %q ignored", at, j+1, k))
					}
				}
			}
		}
	}
	return slips
}

// choiceLetter is a, b, ... z, then c27, c28: ids a bare label gets in order.
func choiceLetter(i int) string {
	if i < 26 {
		return string(rune('a' + i))
	}
	return fmt.Sprintf("c%d", i+1)
}

func sortedKeys(m map[string]any) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}
