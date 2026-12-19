import Link from "next/link";
import { requireViewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { getRankings } from "@/db/queries";
import { formatPoints, type RankingRow } from "@/domain/rankings";
import { SiteNav } from "../SiteNav";

// Recomputed from match history on every request, so it is never prerendered.
export const dynamic = "force-dynamic";
export const metadata = { title: "Rankings | OATW Belt Tracker" };

const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });
const RESULT = { win: "W", loss: "L", halved: "H" } as const;

function Row({ row }: { row: RankingRow }) {
  return (
    <>
      <tr className={row.secondaryEligible ? "eligible" : undefined}>
        <td className="rank">{row.rank ?? "–"}</td>
        <td>
          <details>
            <summary>
              <span className="pname">{row.displayName}</span>
              {row.secondaryEligible && <span className="badge" title="Eligible for the Secondary belt">Secondary</span>}
              {row.tieUnresolved && <span className="badge dim" title="Tied after every tiebreaker">Tied</span>}
            </summary>
            <Breakdown row={row} />
          </details>
        </td>
        <td className="hide-sm">{row.regionLabel ?? "–"}</td>
        <td className="num hide-sm">{row.record}</td>
        <td className="num pts">{formatPoints(row.points)}</td>
      </tr>
    </>
  );
}

function Breakdown({ row }: { row: RankingRow }) {
  return (
    <div className="breakdown">
      <p className="meta">
        @{row.username} · {row.regionLabel ?? "No region set"} · Record {row.record}
        {row.resetAt && ` · Points reset ${day.format(new Date(row.resetAt))}`}
      </p>
      {row.breakdown.length === 0 ? (
        <p className="meta">No matches counting right now.</p>
      ) : (
        <ul>
          {row.breakdown.map((m) => (
            <li key={m.matchId}>
              <div className="bd-head">
                <span className={`res res-${m.result}`}>{RESULT[m.result]}</span>
                <span>vs {m.opponents.join(" + ")}</span>
                <span className="meta">{day.format(new Date(m.at))}</span>
                <strong className="num">{formatPoints(m.total)}</strong>
              </div>
              {m.note && <div className="meta">{m.note}</div>}
              {m.lines.length > 0 && (
                <div className="bd-lines">
                  {m.lines.map((l, i) => (
                    <span key={i}>{l.label} {l.points > 0 ? "+" : ""}{formatPoints(l.points)}</span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default async function RankingsPage({ searchParams }: { searchParams: Promise<{ region?: string }> }) {
  const viewer = await requireViewer();
  const { region } = await searchParams;
  const view = getRankings(getDb(), { regionParam: region });

  return (
    <main>
      <SiteNav current="rankings" viewer={viewer} />
      <header className="hero">
        <p className="kicker">Ohio Against The World</p>
        <h1 style={{ fontSize: "clamp(2.5rem, 9vw, 5rem)" }}>Rankings</h1>
        <p className="tag">{view.countingNote}</p>
      </header>

      <nav className="filters" aria-label="Filter by region">
        {view.filters.map((f) => (
          <Link
            key={f.id ?? "all"}
            href={f.id ? `/rankings?region=${f.id}` : "/rankings"}
            aria-current={view.region === f.id ? "true" : undefined}
          >
            {f.label} <span className="count">{f.count}</span>
          </Link>
        ))}
      </nav>

      {view.ranked.length === 0 ? (
        <p className="meta" style={{ textAlign: "center" }}>No ranked players{view.region ? " in this region" : ""} yet.</p>
      ) : (
        <table className="rankings">
          <thead>
            <tr>
              <th className="rank">#</th><th>Player</th><th className="hide-sm">Region</th>
              <th className="num hide-sm">W-L-H</th><th className="num">Pts</th>
            </tr>
          </thead>
          <tbody>{view.ranked.map((r) => <Row key={r.username} row={r} />)}</tbody>
        </table>
      )}

      {view.notRanked.length > 0 && (
        <section>
          <h2 className="belt-name" style={{ marginTop: 32 }}>Not ranked yet</h2>
          <table className="rankings">
            <tbody>
              {view.notRanked.map((r) => (
                <tr key={r.username}>
                  <td>
                    <details>
                      <summary><span className="pname">{r.displayName}</span></summary>
                      <Breakdown row={r} />
                    </details>
                  </td>
                  <td className="meta">
                    {r.notRankedReason === "no_matches"
                      ? "No matches yet"
                      : r.notRankedReason === "dormant"
                        ? "Hidden: no match in a while"
                        : "Below the match minimum"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <footer className="notes">
        {view.secondaryNote && <p>{view.secondaryNote}</p>}
        <p>{view.resetNote}</p>
        <p>Ranks are league-wide, so they don&apos;t change when you filter by region.</p>
      </footer>
    </main>
  );
}
