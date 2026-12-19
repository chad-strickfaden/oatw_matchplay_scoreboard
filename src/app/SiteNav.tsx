import Link from "next/link";
import type { Viewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { countChallengesWaitingOn } from "@/db/reporting";
import { countPendingSignups, type PlayerStatus } from "@/db/signups";

const NOT_PLAYING: Record<Exclude<PlayerStatus, "approved">, string> = {
  pending: "You're signed up. The Commissioner will approve you once your fee is in. Until then you can look around, but you can't report results or post challenges.",
  declined: "The Commissioner declined your sign-up. Talk to him if that's a mistake.",
  inactive: "The Commissioner has set you as inactive, so you can't report results or post challenges. Your past matches still count.",
};

/** Top bar: where you are, and who you are when login is on. */
export function SiteNav({ current, viewer }: { current: "belts" | "rankings" | "challenges" | "report" | "commissioner"; viewer: Viewer }) {
  const waiting = viewer.username ? countChallengesWaitingOn(getDb(), viewer.username) : 0;
  const signups = viewer.isCommissioner ? countPendingSignups(getDb()) : 0;
  return (
    <>
    <nav className="sitenav" aria-label="Main">
      <div className="sitenav-links">
        <Link href="/" aria-current={current === "belts" ? "page" : undefined}>Belts</Link>
        <Link href="/rankings" aria-current={current === "rankings" ? "page" : undefined}>Rankings</Link>
        <Link href="/challenges" aria-current={current === "challenges" ? "page" : undefined}>
          Challenges{waiting > 0 && <span className="badge warn navcount" title="Challenges waiting on your answer">{waiting}</span>}
        </Link>
        <Link href="/report" aria-current={current === "report" ? "page" : undefined}>Report</Link>
        {viewer.isCommissioner && (
          <Link href="/commissioner" aria-current={current === "commissioner" ? "page" : undefined}>
            Commissioner{signups > 0 && <span className="badge warn navcount" title="Sign-ups waiting for your approval">{signups}</span>}
          </Link>
        )}
      </div>
      {viewer.username && (
        <div className="whoami">
          Signed in as <strong>@{viewer.username}</strong>
          {viewer.isCommissioner && " (Commissioner)"}
          <form action="/logout" method="post"><button type="submit">Sign out</button></form>
        </div>
      )}
    </nav>
    {viewer.status && viewer.status !== "approved" && <p className="notice" role="status">{NOT_PLAYING[viewer.status]}</p>}
    </>
  );
}
