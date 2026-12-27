// Package messagetext projects message markup to the text shown in quotes and notifications.
package messagetext

import (
	"regexp"
	"strings"
)

// Keep these steps in sync with packages/core/src/mentions.ts messagePlainText.
var rules = []struct {
	re          *regexp.Regexp
	replacement string
}{
	{regexp.MustCompile(`@\[([^\]]+)\]\(([0-9a-fA-F-]{36})\)`), "@$1"},
	{regexp.MustCompile("(?s)```(.*?)```"), "$1"},
	{regexp.MustCompile(`(?m)^#{1,3}\s+`), ""},
	{regexp.MustCompile(`(?m)^\s*(?:[-+*]|\d+\.)\s+`), ""},
	{regexp.MustCompile(`\*\*([^*]+)\*\*`), "$1"},
	{regexp.MustCompile(`~~([^~]+)~~`), "$1"},
	{regexp.MustCompile(`\+\+([^+]+)\+\+`), "$1"},
	{regexp.MustCompile(`_([^_]+)_`), "$1"},
	{regexp.MustCompile("`([^`]+)`"), "$1"},
	{regexp.MustCompile(`\[([^\]]+)\]\(https?://[^\s)]+\)`), "$1"},
}

func Plain(body string) string {
	for _, rule := range rules {
		body = rule.re.ReplaceAllString(body, rule.replacement)
	}
	return strings.Join(strings.Fields(body), " ")
}
