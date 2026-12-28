import { find } from "linkifyjs";

export type MarkdownNode =
  | { type: "text"; value: string }
  | {
      type: "strong" | "emphasis" | "underline" | "strike" | "code";
      children: MarkdownNode[];
    }
  | { type: "codeblock"; value: string }
  | { type: "link"; href: string; children: MarkdownNode[] }
  | { type: "mention"; actorID: string; label: string; department?: boolean }
  | { type: "contextMention"; value: "all" | "here" }
  | { type: "heading"; level: 1 | 2 | 3; children: MarkdownNode[] }
  | { type: "list"; ordered: boolean; items: MarkdownNode[][] }
  | { type: "break" };
export function parseMarkdown(
  source: string,
  departments?: readonly string[],
): MarkdownNode[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const result: MarkdownNode[] = [];
  let fence: string[] | null = null;
  for (const line of lines) {
    if (line.startsWith("```")) {
      if (fence) {
        result.push({ type: "codeblock", value: fence.join("\n") });
        fence = null;
      } else fence = [];
      continue;
    }
    if (fence) {
      fence.push(line);
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) {
      if (result.length) result.push({ type: "break" });
      result.push({
        type: "heading",
        level: heading[1]!.length as 1 | 2 | 3,
        children: parseInline(heading[2]!, true, departments),
      });
      continue;
    }
    const listItem = /^(?:([-+*])|(\d+)\.)\s+(.+)$/.exec(line);
    if (listItem) {
      const ordered = Boolean(listItem[2]);
      const previous = result.at(-1);
      const children = parseInline(listItem[3]!, true, departments);
      if (previous?.type === "list" && previous.ordered === ordered)
        previous.items.push(children);
      else {
        if (result.length) result.push({ type: "break" });
        result.push({ type: "list", ordered, items: [children] });
      }
      continue;
    }
    if (result.length) result.push({ type: "break" });
    result.push(...parseInline(line, true, departments));
  }
  if (fence) result.push({ type: "codeblock", value: fence.join("\n") });
  return result;
}
// Link detection is local. Only accept web destinations, never custom schemes
// or links with embedded credentials. Keep the user's original display text.
function webAddress(href: string) {
  if (!/^https?:\/\//i.test(href)) return false;
  try {
    const url = new URL(href);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

function autoLinks(source: string) {
  if (!source.includes(".") && !source.includes("://")) return [];
  return find(source, "url", { defaultProtocol: "https" }).flatMap(
    ({ value, href, start }) => {
      // Linkify can include a closing quote in the path of a Russian URL.
      const label = value.replace(/[»”’…]+$/u, "");
      const target = href.slice(0, href.length - (value.length - label.length));
      if (!webAddress(target)) return [];
      return [{ start, end: start + label.length, label, href: target }];
    },
  );
}

function parseInline(
  source: string,
  formatting: boolean,
  departments?: readonly string[],
): MarkdownNode[] {
  const nodes: MarkdownNode[] = [];
  const pattern =
    /(\*\*[^*]+\*\*|~~[^~]+~~|\+\+[^+]+\+\+|_[^_]+_|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|@\[([^\]]+)\]\(([0-9a-f-]{36})\)|@(all|here)\b)/gi;
  const links = autoLinks(source);
  let cursor = 0;
  let index = 0;
  let match = formatting ? pattern.exec(source) : null;
  // Consume whichever starts first. A URL can contain Markdown delimiters
  // (e.g. /a_b_c or /@here), and code and explicit links own their contents.
  while (match || index < links.length) {
    const url = links[index];
    if (url && url.start < cursor) {
      index++;
      continue;
    }
    if (url && (!match || url.start < match.index)) {
      if (url.start > cursor)
        nodes.push({ type: "text", value: source.slice(cursor, url.start) });
      nodes.push({
        type: "link",
        href: url.href,
        children: [{ type: "text", value: url.label }],
      });
      cursor = url.end;
      index++;
      if (match && match.index < cursor) {
        pattern.lastIndex = cursor;
        match = pattern.exec(source);
      }
      continue;
    }
    if (!match) break;
    const at = match.index;
    if (at > cursor)
      nodes.push({ type: "text", value: source.slice(cursor, at) });
    const value = match[0];
    if (value.startsWith("**"))
      nodes.push({
        type: "strong",
        children: parseInline(value.slice(2, -2), false),
      });
    else if (value.startsWith("_"))
      nodes.push({
        type: "emphasis",
        children: parseInline(value.slice(1, -1), false),
      });
    else if (value.startsWith("~~"))
      nodes.push({
        type: "strike",
        children: parseInline(value.slice(2, -2), false),
      });
    else if (value.startsWith("++"))
      nodes.push({
        type: "underline",
        children: parseInline(value.slice(2, -2), false),
      });
    else if (value.startsWith("`"))
      nodes.push({
        type: "code",
        children: [{ type: "text", value: value.slice(1, -1) }],
      });
    else if (value.startsWith("@["))
      nodes.push({
        type: "mention",
        label: match[2]!,
        actorID: match[3]!,
        ...(departments?.includes(match[3]!) ? { department: true } : {}),
      });
    else if (/^@(all|here)$/i.test(value))
      nodes.push({
        type: "contextMention",
        value: value.slice(1).toLowerCase() as "all" | "here",
      });
    else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(value)!;
      if (webAddress(link[2]!)) {
        nodes.push({
          type: "link",
          href: link[2]!,
          children: [{ type: "text", value: link[1]! }],
        });
      } else nodes.push({ type: "text", value });
    }
    cursor = at + value.length;
    match = pattern.exec(source);
  }
  if (cursor < source.length)
    nodes.push({ type: "text", value: source.slice(cursor) });
  return nodes;
}
