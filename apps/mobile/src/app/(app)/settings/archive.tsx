import { useLocalSearchParams } from "expo-router";
import { ArchiveHistory } from "@/settings/ArchiveHistory";
import { ChatRegistryScreen } from "@/settings/ChatRegistryScreen";
export { RouteError as ErrorBoundary } from "@/ui/RouteError";

export default function Archive() {
  const { id, name } = useLocalSearchParams<{ id?: string; name?: string }>();
  if (typeof id === "string" && /^[a-f0-9-]{36}$/i.test(id))
    return <ArchiveHistory chatID={id} name={name} />;
  return <ChatRegistryScreen archive />;
}
