import Link from "next/link";
import type { Viewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { countChallengesWaitingOn } from "@/db/reporting";

/** Top bar: where you are, and who you are when login is on. */
export function SiteNav({ current, viewer }: { current: "belts" | "rankings" | "challenges" | "report" | "commissioner"; viewer: Viewer }) {
  const waiting = viewer.username ? countChallengesWaitingOn(getDb(), viewer.username) : 0;
  return (
    <nav className="sitenav" aria-label="Main">
      <div className="sitenav-links">
        <Link href="/" aria-current={current === "belts" ? "page" : undefined}>Belts</Link>
        <Link href="/rankings" aria-current={current === "rankings" ? "page" : undefined}>Rankings</Link>
        <Link href="/challenges" aria-current={current === "challenges" ? "page" : undefined}>
          Challenges{waiting > 0 && <span className="badge warn navcount" title="Challenges waiting on your answer">{waiting}</span>}
        </Link>
        <Link href="/report" aria-current={current === "report" ? "page" : undefined}>Report</Link>
        {viewer.isCommissioner && (
          <Link href="/commissioner" aria-current={current === "commissioner" ? "page" : undefined}>Commissioner</Link>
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
  );
}
