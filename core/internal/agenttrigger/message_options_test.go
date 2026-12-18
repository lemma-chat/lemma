package agenttrigger

import (
	"encoding/json"
	"testing"
	"time"
)

func TestScopedMessageRules(t *testing.T) {
	group := "00000000-0000-7000-8000-000000000001"
	direct := "00000000-0000-7000-8000-000000000002"
	agent := "00000000-0000-7000-8000-000000000003"
	s := NewService(nil, nil)
	s.now = time.Now
	for _, test := range []struct {
		kind, config, chat, event string
		mentions                  []string
		want                      bool
	}{
		{"mention", `{}`, group, "message.created", []string{agent, agent}, true},
		{"mention", `{"chat_id":"` + group + `"}`, direct, "message.created", []string{agent}, false},
		{"mention", `{"chat_id":"` + group + `"}`, group, "message.created", []string{agent}, true},
		{"every_message", `{"chat_id":"` + direct + `"}`, direct, "message.created", []string{agent}, true},
		{"every_message", `{"chat_id":"` + direct + `"}`, group, "message.created", nil, false},
		{"every_message", `{"chat_id":"` + group + `","unmentioned_only":true}`, group, "message.created", []string{agent}, false},
		{"every_message", `{"chat_id":"` + group + `","unmentioned_only":true}`, group, "message.created", nil, true},
		{"every_message", `{}`, group, "reaction.added", nil, false},
		{"mention", `{}`, group, "message.updated", []string{agent}, false},
	} {
		normalized, _, err := s.normalize(CreateInput{Type: test.kind, Config: json.RawMessage(test.config)})
		if err != nil {
			t.Fatal(err)
		}
		matched, _ := matches(Trigger{Type: test.kind, Config: normalized.Config}, event{chatID: &test.chat, kind: test.event, mentioned: test.mentions}, agent)
		if matched != test.want {
			t.Errorf("%+v matched=%v", test, matched)
		}
	}
	for _, config := range []string{`{"chat_id":"bad"}`, `{"unmentioned_only":true}`, `{"unknown":true}`} {
		if _, _, err := s.normalize(CreateInput{Type: "mention", Config: json.RawMessage(config)}); err == nil {
			t.Fatalf("accepted %s", config)
		}
	}
}
