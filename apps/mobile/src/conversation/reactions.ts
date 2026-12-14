import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  groupReactions,
  type ClientMessage,
  type MessengerAPI,
  type Reaction,
} from "@comamessenger/core";

export const quickReactions = ["👍", "❤️", "😂", "🎉", "👀", "🙏"];

export type ReactionGroup = { emoji: string; count: number; own: boolean };

export function reactionsKey(messageID: string) {
  return ["reactions", messageID] as const;
}

/** Messages still in the outbox have no server id to react to. */
function persisted(message: ClientMessage) {
  return !message.delivery || message.delivery === "sent";
}

/** Adds the reaction, or removes it when the user already reacted with it. */
export async function toggleReaction(
  api: MessengerAPI,
  queryClient: QueryClient,
  messageID: string,
  emoji: string,
  ownID: string,
) {
  const key = reactionsKey(messageID);
  const reactions =
    queryClient.getQueryData<Reaction[]>(key) ??
    (await api.reactions(messageID));
  const own = reactions.some(
    (reaction) => reaction.emoji === emoji && reaction.actor_id === ownID,
  );
  if (own) await api.unreact(messageID, emoji);
  else await api.react(messageID, emoji);
  await queryClient.invalidateQueries({ queryKey: key });
}

export function useReactions(
  api: MessengerAPI,
  message: ClientMessage,
  ownID: string,
) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [
      ...reactionsKey(message.id),
      "summary",
      message.reaction_summary,
    ],
    queryFn: async () => groupReactions(await api.reactions(message.id), ownID),
    initialData: message.reaction_summary,
    staleTime: message.reaction_summary ? Infinity : 15_000,
    enabled: persisted(message) && !message.deleted_at,
  });
  const groups = query.data ?? [];
  const toggle = (emoji: string) =>
    toggleReaction(api, queryClient, message.id, emoji, ownID);
  return { groups, toggle };
}
