package agent

import "testing"

func TestChatMessageTriggerScope(t *testing.T) {
	for _, kind := range []string{"mention", "every_message"} {
		for _, c := range []struct {
			config, chat string
			want         bool
		}{
			{`{}`, "one", true}, {`{"chat_id":"one"}`, "one", true}, {`{"chat_id":"one"}`, "two", false}, {`broken`, "one", false},
		} {
			_, applies := chatTrigger(kind, []byte(c.config), "UTC", c.chat)
			if applies != c.want {
				t.Fatalf("%s %+v applies=%v", kind, c, applies)
			}
		}
	}
}
