import { matchMessage } from "@/db/templates";
import { CopyBlock } from "../CopyBlock";
import { authConfig } from "@/auth/server";
import Link from "next/link";
import { requireViewer } from "@/auth/server";
import { rules } from "@/config/rules";
import { getDb } from "@/db/client";
import { listActivePlayers } from "@/db/commissioner";
import { getBoard } from "@/db/queries";
import {
  getReportableChallenges, getUnsettledMatches, listPostedResults,
  type PendingMatch, type PostedResult, type ReportableChallenge,
} from "@/db/reporting";
import { etDay, resultLine, sideLabel } from "@/domain/reportForm";
import { SiteNav } from "../SiteNav";
import { confirmResult, disputeResult } from "./actions";
import { QuickReportForm } from "./QuickReportForm";
import { ReportForm } from "./ReportForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Report a result | OATW Belt Tracker" };

const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });
const FORMAT = { singles: "Singles", tag: "Tag team", dual: "Dual" } as Record<string, string>;

const versus = (c: ReportableChallenge) => `${sideLabel(c.side0)} vs ${sideLabel(c.side1)}`;
const line = (p: PendingMatch | PostedResult) =>
  resultLine(sideLabel(p.side0), sideLabel(p.side1), p.result, p.margin, p.forfeit);

function MyResult({ r, viewer, now }: { r: PostedResult; viewer: string; now: string }) {
  const canDispute = r.state === "posted" && r.reportedBy !== viewer && r.forfeit !== "missed_defense" && Date.parse(now) <= Date.parse(r.disputeBy);
  return (
    <article className="pending">
      <p>
        <strong>{line(r)}</strong>{" "}
        {r.state === "disputed" && <span className="badge warn">Disputed</span>}
        {r.state === "stands" && <span className="badge dim">Ruled: stands</span>}
      </p>
      <p className="meta">
        {FORMAT[r.format] ?? r.format}{r.beltName ? ` · ${r.beltName} title` : ""} · played {day.format(new Date(r.playedAt))} · reported by {r.reportedByName}
      </p>
      {r.state === "disputed" && (
        <p className="meta">{r.disputedByName} disputed it: “{r.disputeReason}” It stays posted until the Commissioner rules.</p>
      )}
      {canDispute && (
        <details className="dispute">
          <summary>Not right? Dispute it (until {day.format(new Date(r.disputeBy))})</summary>
          <form action={disputeResult} className="reportform">
            <input type="hidden" name="matchId" value={r.matchId} />
            <label className="field">
              <span>What is wrong?</span>
              <textarea name="reason" required maxLength={500} />
            </label>
            <button type="submit" className="button danger">Send to the Commissioner</button>
            <p className="meta">The result stays posted until the Commissioner rules.</p>
          </form>
        </details>
      )}
    </article>
  );
}

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ challenge?: string; done?: string; confirmed?: string; disputed?: string; error?: string }>;
}) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const nav = <SiteNav current="report" viewer={viewer} title="Report a result" />;

  if (!viewer.username) {
    return (
      <main>
        {nav}
        <p className="notice">Sign-in is switched off on this server, so there is no way to tell who is reporting. Results can only be reported once login is on.</p>
      </main>
    );
  }

  if (!viewer.canPlay) {
    return (
      <main>
        {nav}
        <p className="meta">Only approved players can report a result.</p>
      </main>
    );
  }

  const db = getDb();
  const now = new Date();
  const postsAtOnce = rules.verification.mode === "post_then_dispute";
  const disputeDays = postsAtOnce ? rules.verification.disputeDays : null;
  const challenges = getReportableChallenges(db, viewer.username, viewer.isCommissioner);
  const { needMe, waitingOnOthers } = getUnsettledMatches(db, viewer.username);
  const picked = challenges.find((c) => String(c.id) === sp.challenge);
  // The last 10 by date played, plus any older one still inside its dispute window.
  const myResults = listPostedResults(db, { player: viewer.username, limit: 500 })
    .filter((r, i) => i < 10 || (r.disputeBy !== null && r.disputeBy > now.toISOString()));
  const players = listActivePlayers(db).map((p) => ({ username: p.username, displayName: p.displayName }));
  // Only the reporter gets the Discourse text for the result he just posted.
  const done = myResults.find((r) => String(r.matchId) === sp.done && r.reportedBy === viewer.username);
  const doneText = done ? matchMessage(db, done.matchId, authConfig().baseUrl) : null;
  const belts = getBoard(db, now).map((b) => ({ id: b.beltId, name: b.name, holders: b.vacant ? null : b.holders.map((h) => h.username) }));

  return (
    <main>
      {nav}
      {doneText && <CopyBlock text={doneText} />}
      {sp.done && (
        <p className="notice ok">
          {postsAtOnce
            ? <>Posted. It counts now. <Link href="/rankings">See the rankings</Link></>
            : "Result sent. Points post once everyone in the match confirms it."}
        </p>
      )}
      {sp.confirmed && <p className="notice ok">Confirmed.</p>}
      {sp.disputed && <p className="notice ok">Dispute sent. The result stays posted until the Commissioner rules.</p>}
      {sp.error && <p className="notice error" role="alert">{sp.error}</p>}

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
              {picked.discourseUrl && <a href={picked.discourseUrl} target="_blank" rel="noopener noreferrer">Challenge post</a>}
            </p>
            <ReportForm
              challengeId={picked.id}
              side0={sideLabel(picked.side0)}
              side1={sideLabel(picked.side1)}
              isTitle={picked.beltId !== null}
              today={etDay(Date.now())}
              minDate={etDay(picked.postedAt)}
              disputeDays={disputeDays}
            />
            <p><Link href="/report">← Report a different match</Link></p>
          </>
        ) : (
          <>
            {challenges.length > 0 && (
              <>
                <h3>From an accepted challenge</h3>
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
              </>
            )}
            {rules.requireChallenge ? (
              challenges.length === 0 && (
                <p className="meta">
                  You have no accepted challenges waiting for a result. A match needs an accepted challenge, with its Discourse post, before it can score.
                </p>
              )
            ) : (
              <>
                <h3>{challenges.length > 0 ? "Or any other match" : "Who did you play?"}</h3>
                <QuickReportForm viewer={viewer.username} players={players} belts={belts} today={etDay(now)} disputeDays={rules.verification.disputeDays} />
              </>
            )}
          </>
        )}
      </section>

      {myResults.length > 0 && (
        <section className="panel">
          <h3>Your recent results</h3>
          {myResults.map((r) => <MyResult key={r.matchId} r={r} viewer={viewer.username!} now={now.toISOString()} />)}
        </section>
      )}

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
