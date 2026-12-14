package identity

import "testing"

func TestProviderDisclosure(t *testing.T) {
	for _, tc := range []struct{ provider, url, want string }{
		{"openai", "", "OpenAI"},
		{"anthropic", "", "Anthropic"},
		{"openai-compatible", "https://name:sample@models.example.test:1234/customer/path?token=private", "models.example.test"},
		{"ollama", "invalid-url", ""},
		{"unknown", "https://other.example.test", ""},
	} {
		if got := providerLabel(tc.provider, tc.url); got != tc.want {
			t.Errorf("%s: got %q want %q", tc.provider, got, tc.want)
		}
	}
}
