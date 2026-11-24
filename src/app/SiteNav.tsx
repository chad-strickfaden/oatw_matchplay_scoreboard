import Link from "next/link";
import type { Viewer } from "@/auth/server";

/** Top bar: where you are, and who you are when login is on. */
export function SiteNav({ current, viewer }: { current: "belts" | "rankings" | "challenges" | "report" | "commissioner"; viewer: Viewer }) {
  return (
    <nav className="sitenav" aria-label="Main">
      <div className="sitenav-links">
        <Link href="/" aria-current={current === "belts" ? "page" : undefined}>Belts</Link>
        <Link href="/rankings" aria-current={current === "rankings" ? "page" : undefined}>Rankings</Link>
        <Link href="/challenges" aria-current={current === "challenges" ? "page" : undefined}>Challenges</Link>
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
