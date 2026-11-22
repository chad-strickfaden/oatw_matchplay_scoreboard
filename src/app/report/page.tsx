import Link from "next/link";
import { requireViewer } from "@/auth/server";
import { getDb } from "@/db/client";
import {
  getReportableChallenges, getUnsettledMatches, type PendingMatch, type ReportableChallenge,
} from "@/db/reporting";
import { etDay, resultLine, sideLabel } from "@/domain/reportForm";
import { SiteNav } from "../SiteNav";
import { confirmResult } from "./actions";
import { ReportForm } from "./ReportForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Report a result | OATW Belt Tracker" };

const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });
const FORMAT = { singles: "Singles", tag: "Tag team", dual: "Dual" } as Record<string, string>;

const versus = (c: ReportableChallenge) => `${sideLabel(c.side0)} vs ${sideLabel(c.side1)}`;
const line = (p: PendingMatch) =>
  resultLine(sideLabel(p.side0), sideLabel(p.side1), p.result, p.margin, p.forfeit);

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ challenge?: string; done?: string; confirmed?: string }>;
}) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const nav = <SiteNav current="report" viewer={viewer} />;

  if (!viewer.username) {
    return (
      <main>
        {nav}
        <h2>Report a result</h2>
        <p className="notice">Sign-in is switched off on this server, so there is no way to tell who is reporting. Results can only be reported once login is on.</p>
      </main>
    );
  }

  const db = getDb();
  const challenges = getReportableChallenges(db, viewer.username, viewer.isCommissioner);
  const { needMe, waitingOnOthers } = getUnsettledMatches(db, viewer.username);
  const picked = challenges.find((c) => String(c.id) === sp.challenge);

  return (
    <main>
      {nav}
      <h2>Report a result</h2>
      {sp.done && <p className="notice ok">Result sent. Points post once everyone in the match confirms it.</p>}
      {sp.confirmed && <p className="notice ok">Confirmed.</p>}

      {needMe.length > 0 && (
        <section className="panel">
          <h3>Waiting on you</h3>
          {needMe.map((p) => (
            <article key={p.matchId} className="pending">
              <p><strong>{line(p)}</strong></p>
              <p className="meta">
                {FORMAT[p.format] ?? p.format}{p.beltName ? ` · ${p.beltName} title` : ""} · played {day.format(new Date(p.playedAt))} · reported by {p.reportedByName}
              </p>
              <form action={confirmResult}>
                <input type="hidden" name="matchId" value={p.matchId} />
                <button type="submit" className="button">Yes, that's right</button>
              </form>
              <p className="meta">If it's wrong, don't confirm. Tell the Commissioner.</p>
            </article>
          ))}
        </section>
      )}

      <section className="panel">
        {picked ? (
          <>
            <h3>{versus(picked)}</h3>
            <p className="meta">
              {FORMAT[picked.format] ?? picked.format}{picked.beltName ? ` · ${picked.beltName} title` : ""} ·{" "}
              <a href={picked.discourseUrl} target="_blank" rel="noopener noreferrer">Challenge post</a>
            </p>
            <ReportForm
              challengeId={picked.id}
              side0={sideLabel(picked.side0)}
              side1={sideLabel(picked.side1)}
              isTitle={picked.beltId !== null}
              today={etDay(Date.now())}
              minDate={etDay(picked.postedAt)}
            />
            <p><Link href="/report">← Pick a different match</Link></p>
          </>
        ) : (
          <>
            <h3>Which match?</h3>
            {challenges.length === 0 ? (
              <p className="meta">
                You have no accepted challenges waiting for a result. A match needs an accepted challenge, with its Discourse post, before it can score.
              </p>
            ) : (
              <ul className="pick">
                {challenges.map((c) => (
                  <li key={c.id}>
                    <Link href={`/report?challenge=${c.id}`}>
                      <strong>{versus(c)}</strong>
                      <span className="meta">
                        {FORMAT[c.format] ?? c.format}{c.beltName ? ` · ${c.beltName} title` : ""} · posted {day.format(new Date(c.postedAt))}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      {waitingOnOthers.length > 0 && (
        <section className="panel">
          <h3>Waiting on others</h3>
          {waitingOnOthers.map((p) => {
            const missing = [...p.side0, ...p.side1].filter((s) => !s.confirmed).map((s) => s.displayName);
            return (
              <article key={p.matchId} className="pending">
                <p><strong>{line(p)}</strong></p>
                <p className="meta">Needs {missing.join(" and ")} to confirm.</p>
              </article>
            );
          })}
        </section>
      )}
    </main>
  );
}
