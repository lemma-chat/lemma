import { describe, expect, it } from "vitest";
import { parseMarkdown, type MarkdownNode } from "./markdown";

function links(nodes: MarkdownNode[]): string[] {
  return nodes.flatMap((node) => {
    if (node.type === "link") return [node.href];
    if (node.type === "list") return node.items.flatMap(links);
    return "children" in node ? links(node.children) : [];
  });
}

describe("addresses in messages", () => {
  it("keeps visible text, emoji, punctuation, queries and anchors", () => {
    const text =
      "🐴 lemma.chat, www.lemma.chat/help! http://example.org:8080/a_b_c?x=1&y=2#go «https://lemma.chat/путь» (пример.рф).";
    const tree = parseMarkdown(text);
    expect(links(tree)).toEqual([
      "https://lemma.chat",
      "https://www.lemma.chat/help",
      "http://example.org:8080/a_b_c?x=1&y=2#go",
      "https://lemma.chat/путь",
      "https://пример.рф",
    ]);
    expect(
      tree
        .map((node) =>
          node.type === "text"
            ? node.value
            : node.type === "link" && node.children[0]?.type === "text"
              ? node.children[0].value
              : "",
        )
        .join(""),
    ).toBe(text);
  });
  it("keeps URL delimiters out of Markdown and respects formatting", () => {
    const tree = parseMarkdown(
      "## **lemma.chat**\n- [сайт](https://lemma.chat)\n- https://example.org/a_(b)/@here _да_ @all",
    );
    expect(links(tree)).toEqual([
      "https://lemma.chat",
      "https://lemma.chat",
      "https://example.org/a_(b)/@here",
    ]);
    expect(JSON.stringify(tree)).toContain('"type":"emphasis"');
    expect(JSON.stringify(tree)).toContain('"value":"all"');
  });
  it("ignores code, email, credentials, non-web schemes and filenames", () => {
    const text =
      "mail@lemma.chat 1.0.1 draft.pdf ftp://example.org file:///tmp/test.txt javascript:alert(1) https://name:pass@example.org\n" +
      "`lemma.chat`\n```\nwww.lemma.chat\n```";
    expect(links(parseMarkdown(text))).toEqual([]);
  });
});
