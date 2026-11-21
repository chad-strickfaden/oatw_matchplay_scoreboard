import { getDb } from "@/db/client";
import { getBoard } from "@/db/queries";
import { requireViewer } from "@/auth/server";
import { formatCountdown, type BeltCard } from "@/domain/board";

// Reads the DB on each request, so it is never prerendered at build time.
export const dynamic = "force-dynamic";

const fmtDate = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  dateStyle: "medium",
  timeStyle: "short",
});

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
  const world = board.filter((c) => c.beltId === "world");
  const rest = board.filter((c) => c.beltId !== "world");
  return (
    <main>
      {viewer.username && (
        <nav className="whoami">
          Signed in as <strong>@{viewer.username}</strong>
          {viewer.isCommissioner && " (Commissioner)"}
          <form action="/logout" method="post"><button type="submit">Sign out</button></form>
        </nav>
      )}
      <header className="hero">
        <p className="kicker">Ohio Against The World</p>
        <h1>The Belts</h1>
        <p className="tag">Be weird. Be cut throat.</p>
      </header>
      {world.map((c) => <Card key={c.beltId} card={c} />)}
      <section className="grid">
        {rest.map((c) => <Card key={c.beltId} card={c} />)}
      </section>
    </main>
  );
}
