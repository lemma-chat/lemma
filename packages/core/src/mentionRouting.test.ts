import { describe, it, expect } from "vitest";
import { resolvedMentionActorIDs, messageMentionFields } from "./mentions";

const peer = "00000000-0000-7000-8000-000000000001";
const other = "00000000-0000-7000-8000-000000000002";
describe("conversation routing authority", () => {
  const members = [{ actor_id: peer }, { actor_id: other }];
  it("does not expand quotes, code or quoted actor tokens", () => {
    for (const source of [
      "> @all",
      "> example\n@all",
      "Example `code\n@all`",
      `> @[Peer](${peer})`,
      "```\n@all\n```",
      "~~~text\n@all\n~~~",
      "    @all",
      "Example `@all`",
      "Example ``@here``",
      "«@all»",
      "“@all”",
      '"@all"',
    ]) {
      expect(
        resolvedMentionActorIDs(source, members, { [peer]: "online" }),
        source,
      ).toEqual([]);
    }
  });
  it("keeps selected recipients outside quotes and deduplicates explicit all", () => {
    expect(
      resolvedMentionActorIDs(
        `> @all\n\n@[Peer](${peer}) @[Peer](${peer})`,
        members,
        {},
      ),
    ).toEqual([peer]);
    expect(
      resolvedMentionActorIDs(
        `> Example\n\n@all @[Peer](${peer})`,
        members,
        {},
      ).sort(),
    ).toEqual([peer, other].sort());
  });
  it("uses the same protected fields in web and mobile sends", () => {
    expect(
      messageMentionFields(`> @all\n\nExample \`@[Peer](${peer})\``, {
        members,
        presence: {},
      }),
    ).toEqual({ mentioned_actor_ids: [] });
  });
});
