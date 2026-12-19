import { matchMessage, vacateMessage } from "@/db/templates";
import { CopyBlock } from "../CopyBlock";
import Link from "next/link";
import { authConfig } from "@/auth/server";
import { requireCommissionerViewer } from "@/auth/server";
import { REGIONS } from "@/config/regions";
import { getDb } from "@/db/client";
import { listAdminMatches, listAudit, listPlayers, type AdminMatch } from "@/db/commissioner";
import { getBeltHolders } from "@/db/queries";
import { listPostedResults } from "@/db/reporting";
import { belts as beltsTable } from "@/db/schema";
import { describeAudit } from "@/domain/commissionerForms";
import { etDay, resultLine, sideLabel } from "@/domain/reportForm";
import { SiteNav } from "../SiteNav";
import { deactivateAction, reactivateAction, editAction, forceConfirmAction, rulingAction, missedDefenseAction, playerAction, signupAction, vacateAction, voidAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Commissioner | OATW Belt Tracker" };

const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });
const stamp = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });
const OK: Record<string, string> = {
  voided: "Match voided.", confirmed: "Match confirmed.", edited: "Match edited.",
  player: "Player updated.", vacated: "Belt vacated.", missed: "Missed defense recorded.", ruled: "Ruling recorded.",
  signup_approve: "Player approved.", signup_decline: "Sign-up declined.", signup_deactivate: "Player set as inactive.", signup_reactivate: "Player is active again.",
};
const STATE_LABEL = { confirmed: "Posted", waiting: "Waiting on players", voided: "Voided" } as const;

function MatchCard({ m }: { m: AdminMatch }) {
  const [a, b] = [sideLabel(m.side0), sideLabel(m.side1)];
  const waitingOn = [...m.side0, ...m.side1].filter((p) => !p.confirmed).map((p) => p.displayName);
  return (
    <article className="pending">
      <p>
        <strong>#{m.id} {resultLine(a, b, m.result, m.margin, m.forfeit === "forfeit" ? "forfeit" : null)}</strong>{" "}
        <span className={`badge ${m.state === "confirmed" ? "" : "dim"}`}>{STATE_LABEL[m.state]}</span>
      </p>
      <p className="meta">
        {m.beltName ? `${m.beltName} title · ` : ""}{m.forfeit === "missed_defense" ? "Missed defense · " : ""}
        played {day.format(new Date(m.playedAt))}{m.course ? ` at ${m.course}` : ""} · reported by {m.reportedBy}
        {m.state === "waiting" && waitingOn.length > 0 ? ` · waiting on ${waitingOn.join(" and ")}` : ""}
        {m.forceConfirmedBy && m.forfeit !== "missed_defense" ? ` · force-confirmed by ${m.forceConfirmedBy}` : ""}
        {m.voidReason ? ` · void reason: ${m.voidReason}` : ""}
        {m.scorecard && <> · <a href={`/scorecards/${m.scorecard}`} target="_blank" rel="noopener noreferrer">Scorecard</a></>}
        {m.discourseUrl && <> · <a href={m.discourseUrl} target="_blank" rel="noopener noreferrer">Post</a></>}
      </p>
      {m.state !== "voided" && (
        <details>
          <summary className="linkbutton">Manage</summary>
          <div className="manage">
            <form action={editAction} className="reportform">
              <h4>Edit</h4>
              <input type="hidden" name="matchId" value={m.id} />
              <label className="field"><span>Result</span>
                <select name="result" defaultValue={m.result}>
                  <option value="side0">{a} won</option><option value="side1">{b} won</option><option value="halved">Halved</option>
                </select>
              </label>
              <label className="field"><span>Margin</span><input type="text" name="margin" maxLength={20} defaultValue={m.margin ?? ""} /></label>
              <label className="field"><span>Date played</span><input type="date" name="playedOn" max={etDay(Date.now())} defaultValue={etDay(m.playedAt)} /></label>
              <label className="field"><span>Course</span><input type="text" name="course" maxLength={80} defaultValue={m.course ?? ""} /></label>
              <label className="field"><span>Reason (goes in the audit log)</span><input type="text" name="reason" required /></label>
              <button type="submit" className="button">Save edit</button>
            </form>
            {m.state === "waiting" && (
              <form action={forceConfirmAction} className="reportform">
                <h4>Force-confirm</h4>
                <input type="hidden" name="matchId" value={m.id} />
                <label className="field"><span>Reason</span><input type="text" name="reason" required placeholder="Opponent unresponsive…" /></label>
                <button type="submit" className="button ghost">Confirm for everyone</button>
              </form>
            )}
            <form action={voidAction} className="reportform">
              <h4>Void</h4>
              <input type="hidden" name="matchId" value={m.id} />
              <label className="field"><span>Reason</span><input type="text" name="reason" required /></label>
              <button type="submit" className="button danger">Void match</button>
            </form>
          </div>
        </details>
      )}
    </article>
  );
}

export default async function CommissionerPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const viewer = await requireCommissionerViewer();
  const sp = await searchParams;
  const db = getDb();
  const matches = listAdminMatches(db);
  const disputes = listPostedResults(db, { disputedOnly: true, limit: 50 });
  const players = listPlayers(db);
  const signups = players.filter((p) => p.status === "pending").sort((a, b) => (a.signedUpAt ?? "").localeCompare(b.signedUpAt ?? ""));
  const declined = players.filter((p) => p.status === "declined");
  const roster = players.filter((p) => p.status === "approved" || p.status === "inactive");
  const audit = listAudit(db);
  const holders = getBeltHolders(db);
  const names = new Map(players.map((p) => [p.username, p.displayName]));
  const beltNames = new Map(db.select().from(beltsTable).all().map((b) => [b.id, b.name]));
  const heldBelts = Object.entries(holders).filter(([, h]) => h);
  const world = holders.world;
  const note = Object.keys(OK).find((k) => sp.ok === k);
  const justId = Number(sp.id);
  const { baseUrl } = authConfig();
  const announce = !Number.isInteger(justId) ? null
    : sp.ok === "missed" ? matchMessage(db, justId, baseUrl)
    : sp.ok === "vacated" ? vacateMessage(db, justId, baseUrl)
    : null;

  return (
    <main>
      <SiteNav current="commissioner" viewer={viewer} />
      <h2>Commissioner</h2>
      {sp.error && <p className="notice error" role="alert">{sp.error}</p>}
      {note && <p className="notice ok">{OK[note]}</p>}
      {announce && <CopyBlock text={announce} label="Paste this into the Discourse thread to announce it:" />}
      <p className="meta">Every action here is written to the audit log at the bottom with who did it and why.</p>
      <p><Link href="/commissioner/templates">Message templates →</Link> <span className="meta">Reword the copy-and-paste text for the Discourse thread.</span></p>

      <section className="panel" id="signups">
        <h3>Sign-ups {signups.length > 0 && <span className="badge warn">{signups.length}</span>}</h3>
        <p className="meta">A group member signs up by signing in for the first time. He can't play until you approve him.</p>
        {signups.length === 0 && <p className="meta">Nobody is waiting.</p>}
        {signups.map((p) => (
          <form key={p.username} action={signupAction} className="playerrow">
            <input type="hidden" name="username" value={p.username} />
            <span className="uname">@{p.username}</span>
            <span className="meta">{p.signedUpAt ? `signed up ${day.format(new Date(p.signedUpAt))}` : ""}</span>
            <input type="text" name="paidNote" maxLength={200} placeholder="Fee note, e.g. Venmo 12/20" aria-label={`Fee note for ${p.username}`} />
            <button type="submit" name="decision" value="approve" className="button">Paid, approve</button>
            <button type="submit" name="decision" value="decline" className="button ghost">Decline</button>
          </form>
        ))}
        {declined.length > 0 && (
          <details>
            <summary className="meta">Declined ({declined.length})</summary>
            {declined.map((p) => (
              <form key={p.username} action={signupAction} className="playerrow">
                <input type="hidden" name="username" value={p.username} />
                <span className="uname">@{p.username}</span>
                <input type="text" name="paidNote" maxLength={200} placeholder="Fee note" aria-label={`Fee note for ${p.username}`} />
                <button type="submit" name="decision" value="approve" className="button ghost">Approve after all</button>
              </form>
            ))}
          </details>
        )}
      </section>

      <section className="panel" id="disputes">
        <h3>Disputes {disputes.length > 0 && <span className="badge warn">{disputes.length}</span>}</h3>
        {disputes.length === 0 ? <p className="meta">No disputed results. A disputed result stays posted until you rule.</p> : disputes.map((d) => (
          <article key={d.matchId} className="pending">
            <p><strong>#{d.matchId} {resultLine(sideLabel(d.side0), sideLabel(d.side1), d.result, d.margin, d.forfeit)}</strong></p>
            <p className="meta">
              {d.beltName ? `${d.beltName} title · ` : ""}played {day.format(new Date(d.playedAt))} · reported by {d.reportedByName}
            </p>
            <p>{d.disputedByName} says: “{d.disputeReason}”</p>
            <form action={rulingAction} className="reportform">
              <input type="hidden" name="matchId" value={d.matchId} />
              <label className="field"><span>Your ruling (goes in the audit log)</span><input type="text" name="reason" required /></label>
              <div className="actions">
                <button type="submit" name="ruling" value="stands" className="button">Result stands</button>
                <button type="submit" name="ruling" value="void" className="button danger">Void the match</button>
              </div>
              <p className="meta">To correct the result instead, edit match #{d.matchId} below, then rule that it stands.</p>
            </form>
          </article>
        ))}
      </section>

      <section className="panel" id="matches">
        <h3>Matches</h3>
        {matches.length === 0 ? <p className="meta">No matches yet.</p> : matches.map((m) => <MatchCard key={m.id} m={m} />)}
      </section>

      <section className="panel" id="belts">
        <h3>Belts</h3>
        <article className="pending">
          <h4>Missed World defense</h4>
          {world ? (
            <form action={missedDefenseAction} className="reportform">
              <p className="meta">The champ ({world.map((u) => names.get(u) ?? u).join(" & ")}) missed the deadline. The contender takes the belt and the champ takes a title loss (points follow the missed-defense setting).</p>
              <label className="field"><span>Contender</span>
                <select name="contender" required defaultValue="">
                  <option value="" disabled>Choose…</option>
                  {players.filter((p) => !world.includes(p.username)).map((p) => <option key={p.username} value={p.username}>{p.displayName}</option>)}
                </select>
              </label>
              <label className="field"><span>Defense was due</span><input type="date" name="playedOn" required max={etDay(Date.now())} defaultValue={etDay(Date.now())} /></label>
              <button type="submit" className="button danger">Record missed defense</button>
            </form>
          ) : <p className="meta">The World belt is vacant.</p>}
        </article>
        <article className="pending">
          <h4>Vacate a belt</h4>
          {heldBelts.length === 0 ? <p className="meta">Every belt is vacant.</p> : (
            <form action={vacateAction} className="reportform">
              <label className="field"><span>Belt</span>
                <select name="belt" required defaultValue="">
                  <option value="" disabled>Choose…</option>
                  {heldBelts.map(([id, h]) => <option key={id} value={id}>{beltNames.get(id) ?? id} ({h!.map((u) => names.get(u) ?? u).join(" & ")})</option>)}
                </select>
              </label>
              <label className="field"><span>Reason <em>(optional)</em></span><input type="text" name="reason" /></label>
              <p className="meta">Counts as a title loss for the holders, including the points reset.</p>
              <button type="submit" className="button danger">Vacate belt</button>
            </form>
          )}
        </article>
      </section>

      <section className="panel" id="players">
        <h3>Players</h3>
        {roster.map((p) => (
          <form key={p.username} action={playerAction} className="playerrow">
            <input type="hidden" name="username" value={p.username} />
            <span className="uname">@{p.username}</span>
            <input type="text" name="displayName" defaultValue={p.displayName} maxLength={60} aria-label={`Display name for ${p.username}`} required />
            <select name="region" defaultValue={p.region ?? ""} aria-label={`Region for ${p.username}`}>
              <option value="">No region</option>
              {Object.entries(REGIONS).map(([id, r]) => <option key={id} value={id}>{r.label}</option>)}
            </select>
            <button type="submit" className="button ghost">Save</button>
            {p.status === "inactive"
              ? <><span className="badge dim">Inactive</span><button type="submit" formAction={reactivateAction} className="button ghost">Make active</button></>
              : p.username !== viewer.actor && <button type="submit" formAction={deactivateAction} className="button ghost">Make inactive</button>}
            {p.paidNote && <span className="meta">Fee: {p.paidNote}</span>}
          </form>
        ))}
      </section>

      <section className="panel" id="audit">
        <h3>Audit log</h3>
        {audit.length === 0 ? <p className="meta">Nothing yet.</p> : audit.map((a) => (
          <article key={a.id} className="pending">
            <p>{describeAudit(a)}</p>
            <p className="meta">{stamp.format(new Date(a.at))} · {a.actor}</p>
          </article>
        ))}
      </section>
    </main>
  );
}
