import { getDb } from "@/db/client";
import { getBoard } from "@/db/queries";
import Link from "next/link";
import { listChallenges, listPostedResults } from "@/db/reporting";
import { respond } from "./challenges/actions";
import { resultLine, sideLabel } from "@/domain/reportForm";
import { requireViewer } from "@/auth/server";
import { SiteNav } from "./SiteNav";
import { formatCountdown, type BeltCard } from "@/domain/board";

// Reads the DB on each request, so it is never prerendered at build time.
export const dynamic = "force-dynamic";

const fmtDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  dateStyle: "medium",
  timeStyle: "short",
});

const fmtDay = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });

function Card({ card }: { card: BeltCard }) {
  const isWorld = card.beltId === "world";
  return (
    <article className={`belt ${isWorld ? "belt-world" : ""} ${card.vacant ? "belt-vacant" : ""}`}>
      <h2 className="belt-name">{card.name}</h2>
      {card.vacant ? (
        <>
          <p className="holder">VACANT</p>
          <p className="meta">First sanctioned match for this belt wins it.</p>
        </>
      ) : (
        <>
          <p className="holder">
            {card.holders.map((h) => `@${h.displayName}`).join(" + ")}
          </p>
          <dl className="stats">
            <div><dt>Days held</dt><dd>{card.daysHeld}</dd></div>
            <div><dt>Defenses</dt><dd>{card.defenses}</dd></div>
          </dl>
          {card.heldSince && (
            <p className="meta">Reign began {fmtDate.format(new Date(card.heldSince))} ET</p>
          )}
          {card.defenseDueAt && card.msUntilDue !== null && (
            <p className={`defense ${card.overdue ? "overdue" : ""}`}>
              Next defense due {fmtDate.format(new Date(card.defenseDueAt))} ET
              <strong>{formatCountdown(card.msUntilDue)}</strong>
            </p>
          )}
        </>
      )}
    </article>
  );
}

export default async function Home() {
  const viewer = await requireViewer();
  const board = getBoard(getDb());
  const latest = listPostedResults(getDb(), { limit: 8 });
  const challenges = listChallenges(getDb());
  const me = viewer.username;
  const needMe = challenges.filter((c) => c.status === "open" && c.side1.some((p) => p.username === me));
  const live = challenges.filter((c) => (c.status === "open" || c.status === "accepted") && !needMe.includes(c)).slice(0, 8);
  const world = board.filter((c) => c.beltId === "world");
  const rest = board.filter((c) => c.beltId !== "world");
  return (
    <main>
      <SiteNav current="belts" viewer={viewer} />
      <header className="hero">
        <p className="kicker">Ohio Against The World</p>
        <h1>The Belts</h1>
        <p className="tag">Be weird. Be cut throat.</p>
      </header>
      {world.map((c) => <Card key={c.beltId} card={c} />)}
      <section className="grid">
        {rest.map((c) => <Card key={c.beltId} card={c} />)}
      </section>
      {needMe.length > 0 && (
        <section className="panel">
          <h3>You have been challenged <span className="badge warn">{needMe.length}</span></h3>
          {needMe.map((c) => (
            <article key={c.id} className="pending">
              <p><strong>{sideLabel(c.side0)} called you out</strong> {c.beltName && <span className="badge">{c.beltName} title</span>}</p>
              <p className="meta">Posted {fmtDay.format(new Date(c.postedAt))}</p>
              <form action={respond} className="actions">
                <input type="hidden" name="challengeId" value={c.id} />
                <button type="submit" name="response" value="accepted" className="button">Accept</button>
                <button type="submit" name="response" value="declined" className="button ghost">Decline</button>
              </form>
            </article>
          ))}
        </section>
      )}
      {live.length > 0 && (
        <section className="panel">
          <h3>Challenges</h3>
          <ul className="results">
            {live.map((c) => (
              <li key={c.id}>
                <strong>{sideLabel(c.side0)} vs {sideLabel(c.side1)}</strong>{" "}
                {c.beltName && <span className="badge">{c.beltName} title</span>}{" "}
                <span className="badge dim">{c.status === "accepted" ? "Accepted" : "Waiting for an answer"}</span>
                <p className="meta">Posted {fmtDay.format(new Date(c.postedAt))}</p>
              </li>
            ))}
          </ul>
          <p className="meta"><Link href="/challenges">All challenges, or post one →</Link></p>
        </section>
      )}
      {latest.length > 0 && (
        <section className="panel">
          <h3>Latest results</h3>
          <ul className="results">
            {latest.map((r) => (
              <li key={r.matchId}>
                <strong>{resultLine(sideLabel(r.side0), sideLabel(r.side1), r.result, r.margin, r.forfeit === "forfeit" ? "forfeit" : null)}</strong>{" "}
                {r.beltName && <span className="badge">{r.beltName} title</span>}{" "}
                {r.state === "disputed" && <span className="badge warn">Disputed</span>}
                <p className="meta">
                  {fmtDay.format(new Date(r.playedAt))}{r.course ? ` at ${r.course}` : ""}{r.forfeit === "missed_defense" ? " · missed defense" : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
