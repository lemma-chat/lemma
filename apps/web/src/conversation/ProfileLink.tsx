import { useContext, type ReactNode } from "react";
import { MessengerContext } from "../shell/MessengerContext";

/** The public demo shares the message renderer but has no member directory. */
export function ProfileLink({
  actorID,
  className,
  label,
  children,
}: {
  actorID: string;
  className: string;
  label?: string;
  children: ReactNode;
}) {
  const messenger = useContext(MessengerContext);
  if (!messenger) return <span className={className}>{children}</span>;
  const href = `/members/${actorID}`;
  return (
    <a
      href={href}
      className={className}
      aria-label={label}
      onClick={(event) => {
        if (
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          event.button !== 0
        )
          return;
        event.preventDefault();
        if (window.getSelection()?.type !== "Range") messenger.navigate(href);
      }}
    >
      {children}
    </a>
  );
}
