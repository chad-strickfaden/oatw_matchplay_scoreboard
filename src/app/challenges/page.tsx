import Link from "next/link";
import { authConfig, requireViewer } from "@/auth/server";
import { activeBelts, rules } from "@/config/rules";
import { challengeMessage } from "@/db/templates";
import { CopyBlock } from "../CopyBlock";
import { getDb } from "@/db/client";
import { getBeltHolders } from "@/db/queries";
import { listChallenges, type ReportableChallenge } from "@/db/reporting";
import { players as playersTable, belts as beltsTable } from "@/db/schema";
import { etDay, sideLabel } from "@/domain/reportForm";
import { SiteNav } from "../SiteNav";
import { respond, withdraw } from "./actions";
import { ChallengeForm, type BeltOption } from "./ChallengeForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Challenges | OATW Belt Tracker" };

const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });
const FORMAT = { singles: "Singles", tag: "Tag team", dual: "Dual" } as Record<string, string>;
const TAG = { best_ball: " (Best Ball)", alt_shot: " (Alternate Shot)" } as Record<string, string>;
const NOTICE: Record<string, string> = {
  posted: "Challenge posted. They will see it on the belt board and here until they accept or decline.",
  accepted: "Accepted. Play the match, then report the result.",
  declined: "Declined.",
  withdrawn: "Challenge withdrawn.",
};

function Meta({ c }: { c: ReportableChallenge }) {
  return (
    <p className="meta">
      {FORMAT[c.format] ?? c.format}{TAG[c.tagFormat ?? ""] ?? ""}{c.beltName ? ` · ${c.beltName} title` : ""} · posted {day.format(new Date(c.postedAt))}
      {c.discourseUrl && <> · <a href={c.discourseUrl} target="_blank" rel="noopener noreferrer">Post</a></>}
    </p>
  );
}

const Title = ({ c }: { c: ReportableChallenge }) => (
  <p><strong>{sideLabel(c.side0)} vs {sideLabel(c.side1)}</strong></p>
);

export default async function ChallengesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const db = getDb();
  const all = listChallenges(db);
  const me = viewer.username;
  const mine = (side: { username: string }[]) => me !== null && side.some((p) => p.username === me);

  const needMe = all.filter((c) => c.status === "open" && mine(c.side1));
  const open = all.filter((c) => c.status === "open" && !mine(c.side1));
  const accepted = all.filter((c) => c.status === "accepted");
  const recent = all.filter((c) => !["open", "accepted"].includes(c.status)).slice(0, 15);

  const holders = getBeltHolders(db);
  const playerRows = db.select().from(playersTable).all();
  const names = new Map(playerRows.map((p) => [p.username, p.displayName]));
  const beltRows = db.select().from(beltsTable).orderBy(beltsTable.sortOrder).all();
  const beltOptions: BeltOption[] = beltRows
    .filter((b) => (activeBelts() as readonly string[]).includes(b.id))
    .map((b) => ({
      id: b.id,
      name: b.name,
      holders: holders[b.id]?.map((u) => names.get(u) ?? u) ?? null,
      tag: b.id.startsWith("tag"),
    }));
  const playerOptions = playerRows
    .filter((p) => p.username !== me && p.status === "approved")
    .map(({ username, displayName }) => ({ username, displayName }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  const notice = Object.keys(NOTICE).find((k) => sp[k]);
  // Only the challenging side gets the Discourse text for the challenge it just posted.
  const posted = all.find((c) => String(c.id) === sp.posted && mine(c.side0));
  const postedText = posted ? challengeMessage(db, posted.id, authConfig().baseUrl) : null;

  return (
    <main>
      <SiteNav current="challenges" viewer={viewer} title="Challenges" />
      {sp.error && <p className="notice error" role="alert">{sp.error}</p>}
      {notice && <p className="notice ok">{NOTICE[notice]}</p>}
      {postedText && <CopyBlock text={postedText} />}

      {needMe.length > 0 && (
        <section className="panel">
          <h3>Waiting on you</h3>
          {needMe.map((c) => (
            <article key={c.id} className="pending">
              <Title c={c} />
              <Meta c={c} />
              <form action={respond} className="actions">
                <input type="hidden" name="challengeId" value={c.id} />
                <button type="submit" name="response" value="accepted" className="button">Accept</button>
                <button type="submit" name="response" value="declined" className="button ghost">Decline</button>
              </form>
            </article>
          ))}
        </section>
      )}

      <section className="panel">
        {me === null ? (
          <p className="meta">Sign-in is switched off on this server, so challenges can only be viewed. Posting needs login.</p>
        ) : !viewer.canPlay ? (
          <p className="meta">Only approved players can post a challenge.</p>
        ) : (
          <details open={sp.error !== undefined ? false : needMe.length === 0 && !notice}>
            <summary><h3 style={{ display: "inline" }}>Post a challenge</h3></summary>
            <ChallengeForm belts={beltOptions} players={playerOptions} today={etDay(Date.now())} urlOptional={!rules.requireChallenge} />
          </details>
        )}
      </section>

      {accepted.length > 0 && (
        <section className="panel">
          <h3>Accepted, waiting for a result</h3>
          {accepted.map((c) => (
            <article key={c.id} className="pending">
              <Title c={c} />
              <Meta c={c} />
              {(mine(c.side0) || mine(c.side1) || viewer.isCommissioner) && (
                <Link href={`/report?challenge=${c.id}`}>Report the result →</Link>
              )}
            </article>
          ))}
        </section>
      )}

      {open.length > 0 && (
        <section className="panel">
          <h3>Waiting for an answer</h3>
          {open.map((c) => (
            <article key={c.id} className="pending">
              <Title c={c} />
              <Meta c={c} />
              {mine(c.side0) && (
                <details>
                  <summary>Text for the Discourse thread</summary>
                  <CopyBlock text={challengeMessage(db, c.id, authConfig().baseUrl) ?? ""} label="Paste this into the Discourse thread:" />
                </details>
              )}
              {(mine(c.side0) || viewer.isCommissioner) && (
                <form action={withdraw}>
                  <input type="hidden" name="challengeId" value={c.id} />
                  <button type="submit" className="linkbutton">Withdraw</button>
                </form>
              )}
            </article>
          ))}
        </section>
      )}

      {recent.length > 0 && (
        <section className="panel">
          <h3>Recent</h3>
          {recent.map((c) => (
            <article key={c.id} className="pending">
              <Title c={c} />
              <p className="meta">
                <span className="badge dim">{c.status}</span> {FORMAT[c.format] ?? c.format}{TAG[c.tagFormat ?? ""] ?? ""}{c.beltName ? ` · ${c.beltName} title` : ""} · posted {day.format(new Date(c.postedAt))}
                {c.discourseUrl && <> · <a href={c.discourseUrl} target="_blank" rel="noopener noreferrer">Post</a></>}
              </p>
            </article>
          ))}
        </section>
      )}

      {all.length === 0 && <p className="meta">No challenges yet. Post the first one.</p>}
    </main>
  );
}
