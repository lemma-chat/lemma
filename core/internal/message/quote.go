package message

import (
	"strings"
	"unicode/utf16"

	"github.com/comamessenger/comamessenger/core/internal/messagetext"
)

func (q ReplyQuote) valid(body string, version int) bool {
	if q.Version != version || q.Start < 0 || q.End <= q.Start {
		return false
	}
	units := utf16.Encode([]rune(messagetext.Plain(body)))
	if q.End > len(units) {
		return false
	}
	// A boundary inside a surrogate pair would change the quoted text.
	low := func(u uint16) bool { return u >= 0xdc00 && u <= 0xdfff }
	if low(units[q.Start]) || (q.End < len(units) && low(units[q.End])) {
		return false
	}
	return strings.TrimSpace(string(utf16.Decode(units[q.Start:q.End]))) != ""
}
