import Link from "next/link";
import type { ReactNode } from "react";
import { authConfig, type Viewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { countChallengesWaitingOn } from "@/db/reporting";
import { countPendingSignups, type PlayerStatus } from "@/db/signups";
import { setThemeAction } from "./profile/actions";

const NOT_PLAYING: Record<Exclude<PlayerStatus, "approved">, string> = {
  pending: "You're signed up. The Commissioner will approve you once your fee is in. Until then you can look around, but you can't report results or post challenges.",
  declined: "The Commissioner declined your sign-up. Talk to him if that's a mistake.",
  inactive: "The Commissioner has set you as inactive, so you can't report results or post challenges. Your past matches still count.",
};

/** The navy band at the top of every page: logo, page title, and whatever goes in the bar. */
export function Masthead({ title, tag, big, children }: { title: string; tag?: ReactNode; big?: boolean; children?: ReactNode }) {
  return (
    <header className="top">
      <div className="sitenav">
        <Link href="/" className="plate" aria-label="Ohio Against The World, belt board">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logos/ohio-roost-2-by-1-white-outline.svg" alt="Ohio Against The World" width={627} height={350} />
        </Link>
        {children}
      </div>
      <div className="hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="mark" src="/logos/ohio-roost-main-1-by-1-white.svg" alt="" width={405} height={408} />
        <div>
          <p className="kicker">Match Play</p>
          <h1 className={big ? "big" : undefined}>{title}</h1>
          {tag && <p className="tag">{tag}</p>}
        </div>
      </div>
    </header>
  );
}

type Page = "belts" | "rankings" | "challenges" | "report" | "commissioner" | "profile" | "help" | "none";

/** Top band: where you are, and who you are when login is on. */
export function SiteNav({ current, viewer, title, tag, big }: { current: Page; viewer: Viewer; title: string; tag?: ReactNode; big?: boolean }) {
  const waiting = viewer.username ? countChallengesWaitingOn(getDb(), viewer.username) : 0;
  const signups = viewer.isCommissioner ? countPendingSignups(getDb()) : 0;
  return (
    <>
    <Masthead title={title} tag={tag} big={big}>
      <nav className="sitenav-links" aria-label="Main">
        <Link href="/" aria-current={current === "belts" ? "page" : undefined}>Belts</Link>
        <Link href="/rankings" aria-current={current === "rankings" ? "page" : undefined}>Rankings</Link>
        <Link href="/challenges" aria-current={current === "challenges" ? "page" : undefined}>
          Challenges{waiting > 0 && <span className="badge warn navcount" title="Challenges waiting on your answer">{waiting}</span>}
        </Link>
        <Link href="/report" aria-current={current === "report" ? "page" : undefined}>Report</Link>
        <Link href="/help" aria-current={current === "help" ? "page" : undefined}>Help</Link>
        {viewer.isCommissioner && (
          <Link href="/commissioner" aria-current={current === "commissioner" ? "page" : undefined}>
            Commissioner{signups > 0 && <span className="badge warn navcount" title="Sign-ups waiting for your approval">{signups}</span>}
          </Link>
        )}
      </nav>
      {viewer.username && (
        <div className="whoami">
          <form action={setThemeAction} className="mode" aria-label="Light or dark">
            <button type="submit" name="theme" value="light" className="mode-light">Light</button>
            <button type="submit" name="theme" value="dark" className="mode-dark">Dark</button>
          </form>
          <Link href="/profile" aria-current={current === "profile" ? "page" : undefined} title="Your profile">
            @{viewer.username}
          </Link>
          <form action="/logout" method="post"><button type="submit">Sign out</button></form>
        </div>
      )}
    </Masthead>
    {authConfig().demoPasscode && <p className="notice" role="note"><strong>Demo.</strong> Every match, result and ranking here is made up for testing. Nothing you do here counts, and no email is sent.</p>}
    {viewer.status && viewer.status !== "approved" && <p className="notice" role="status">{NOT_PLAYING[viewer.status]}</p>}
    {current !== "help" && current !== "commissioner" && current !== "none" && (
      <p className="meta"><Link href={`/help/${({ belts: "belts-rankings", rankings: "belts-rankings", challenges: "challenge", report: "report", profile: "profile" })[current]}`}>Need a hand? Walk me through this →</Link></p>
    )}
    </>
  );
}
