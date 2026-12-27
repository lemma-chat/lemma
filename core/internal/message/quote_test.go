package message

import "testing"

func TestQuoteRange(t *testing.T) {
	body := "**Да** 👍  и [нет](https://example.org)"
	for _, q := range []ReplyQuote{{1, 0, 2}, {1, 3, 5}, {1, 8, 11}} {
		if !q.valid(body, 1) {
			t.Errorf("valid range rejected: %+v", q)
		}
	}
	for _, q := range []ReplyQuote{{2, 0, 2}, {1, -1, 1}, {1, 2, 3}, {1, 4, 5}, {1, 3, 4}, {1, 8, 12}} {
		if q.valid(body, 1) {
			t.Errorf("invalid range accepted: %+v", q)
		}
	}
}
