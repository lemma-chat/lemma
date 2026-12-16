import { useAllActors } from "../org/useOrg";
import { useTranslation } from "react-i18next";
import { EmptyState, InlineError, SkeletonRow } from "../ui";
import { useMessenger } from "../shell/MessengerContext";
import { DirectoryDetailHead } from "./DirectoryPage";
import { MemberProfile } from "./MemberProfile";

/** Mobile route `/members/:actorId` — the profile as a full screen. */
export function MemberProfilePage({ actorID }: { actorID: string }) {
  const { t } = useTranslation();
  const { api, navigate } = useMessenger();
  const back = () => navigate("/members");
  const query = useAllActors(api);
  const actor = query.data?.find((item) => item.actor_id === actorID);
  if (query.isLoading) {
    return (
      <div className="member-profile member-profile--page">
        <DirectoryDetailHead onBack={back} title={t("memberProfileTitle")} />
        <div className="member-profile__scroll">
          <SkeletonRow avatar={64} lines={["40%", "60%"]} />
        </div>
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="member-profile member-profile--page">
        <DirectoryDetailHead onBack={back} title={t("memberProfileTitle")} />
        <InlineError center title={t("threadsLoadFailed")} retryLabel={t("retry")} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  if (!actor) {
    return (
      <div className="member-profile member-profile--page">
        <DirectoryDetailHead onBack={back} title={t("memberProfileTitle")} />
        <EmptyState title={t("memberNotFound")} />
      </div>
    );
  }
  return <MemberProfile actor={actor} onBack={back} standalone />;
}
