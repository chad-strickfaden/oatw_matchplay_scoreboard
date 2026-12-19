"use client";

import { useActionState, useState } from "react";
import { beltOnOffer } from "@/domain/quickReport";
import { submitQuickReport, type QuickState } from "./actions";

interface Props {
  viewer: string;
  players: { username: string; displayName: string }[];
  /** Belts in play: id, name and current holders (null when vacant). */
  belts: { id: string; name: string; holders: string[] | null }[];
  today: string;
  disputeDays: number;
}

const empty: QuickState = {
  errors: {},
  values: { format: "singles", partner: "", opp1: "", opp2: "", outcome: "", belt: "", tagFormat: "", playedOn: "", margin: "", course: "", forfeit: "" },
};

export function QuickReportForm({ viewer, players, belts, today, disputeDays }: Props) {
  const [state, action, pending] = useActionState(submitQuickReport, empty);
  const { errors, values } = state;
  const [format, setFormat] = useState(values.format || "singles");
  const [partner, setPartner] = useState(values.partner);
  const [opp1, setOpp1] = useState(values.opp1);
  const [opp2, setOpp2] = useState(values.opp2);
  const [title, setTitle] = useState(values.belt !== "");
  const tag = format === "tag";
  const err = (k: keyof typeof errors) => (errors[k] ? <p className="field-error" role="alert">{errors[k]}</p> : null);

  const others = players.filter((p) => p.username !== viewer);
  const name = (u: string) => players.find((p) => p.username === u)?.displayName ?? u;
  const mine = tag ? [viewer, partner] : [viewer];
  const theirs = tag ? [opp1, opp2] : [opp1];
  const ready = [...mine, ...theirs].every(Boolean);
  const holderMap = Object.fromEntries(belts.map((b) => [b.id, b.holders ?? undefined]));
  const offer = ready ? beltOnOffer(format, mine, theirs, holderMap) : null;
  const belt = offer ? belts.find((b) => b.id === offer.beltId) : undefined;
  const isTitle = title && belt !== undefined;
  const them = theirs.filter(Boolean).map(name).join(" & ") || (tag ? "They" : "Opponent");

  const pick = (field: "partner" | "opp1" | "opp2", value: string, set: (v: string) => void, label: string) => (
    <label className="field">
      <span>{label}</span>
      <select name={field} value={value} onChange={(e) => set(e.target.value)} required>
        <option value="" disabled>Choose…</option>
        {others.map((p) => <option key={p.username} value={p.username}>{p.displayName}</option>)}
      </select>
      {err(field)}
    </label>
  );

  return (
    <form action={action} className="reportform">
      {errors.form && <p className="notice error" role="alert">{errors.form}</p>}

      <div className="segmented" role="radiogroup" aria-label="Match type">
        <label><input type="radio" name="format" value="singles" checked={!tag} onChange={() => setFormat("singles")} /><span>Singles</span></label>
        <label><input type="radio" name="format" value="tag" checked={tag} onChange={() => setFormat("tag")} /><span>Tag team</span></label>
      </div>

      {tag && pick("partner", partner, setPartner, "Your partner")}
      {pick("opp1", opp1, setOpp1, tag ? "First opponent" : "Who did you play?")}
      {tag && pick("opp2", opp2, setOpp2, "Second opponent")}

      <fieldset>
        <legend>Who won?</legend>
        <div className="outcome">
          <label><input type="radio" name="outcome" value="won" defaultChecked={values.outcome === "won"} required /><span>{tag ? "We won" : "I won"}</span></label>
          <label><input type="radio" name="outcome" value="lost" defaultChecked={values.outcome === "lost"} /><span>{them} won</span></label>
          <label><input type="radio" name="outcome" value="halved" defaultChecked={values.outcome === "halved"} /><span>Halved</span></label>
        </div>
        {err("outcome")}
      </fieldset>

      {belt && offer && (
        <label className="choice">
          <input type="checkbox" checked={title} onChange={(e) => setTitle(e.target.checked)} />
          {offer.holders === "vacant"
            ? `This was for the vacant ${belt.name} belt`
            : `The ${belt.name} belt was on the line`}
        </label>
      )}
      {isTitle && <input type="hidden" name="belt" value={belt.id} />}
      {err("belt")}

      {tag && (
        <label className="field">
          <span>Format {isTitle ? <strong>(challengers' pick)</strong> : <em>(optional)</em>}</span>
          <select name="tagFormat" defaultValue={values.tagFormat} required={isTitle}>
            <option value="">{isTitle ? "Choose…" : "Not recorded"}</option>
            <option value="best_ball">Best ball</option>
            <option value="alt_shot">Alternate shot</option>
          </select>
          {err("tagFormat")}
        </label>
      )}

      {isTitle && (
        <label className="field">
          <span>Scorecard photo <strong>(required for a title match)</strong></span>
          <input type="file" name="scorecard" accept="image/jpeg,image/png,image/webp,image/heic" />
          {err("scorecard")}
          {Object.keys(errors).length > 0 && <small>Choose the photo again if you had one selected.</small>}
        </label>
      )}

      <details className="more" open={Boolean(errors.playedOn || errors.margin || errors.course || values.margin || values.course || values.forfeit)}>
        <summary>More details <em>(optional)</em></summary>
        <div className="reportform">
          <label className="field">
            <span>Date played</span>
            <input type="date" name="playedOn" max={today} defaultValue={values.playedOn || today} />
            {err("playedOn")}
          </label>
          <label className="field">
            <span>Margin</span>
            <input type="text" name="margin" maxLength={20} placeholder="2&1, 1 up…" defaultValue={values.margin} />
            {err("margin")}
          </label>
          <label className="field">
            <span>Course</span>
            <input type="text" name="course" maxLength={80} defaultValue={values.course} />
            {err("course")}
          </label>
          <label className="choice">
            <input type="checkbox" name="forfeit" value="forfeit" defaultChecked={values.forfeit === "forfeit"} /> Ended by forfeit
          </label>
          {!isTitle && (
            <label className="field">
              <span>Scorecard photo</span>
              <input type="file" name="scorecard" accept="image/jpeg,image/png,image/webp,image/heic" />
              {err("scorecard")}
            </label>
          )}
        </div>
      </details>

      <button type="submit" className="button big" disabled={pending}>{pending ? "Posting…" : "Post result"}</button>
      <p className="meta">It posts right away. The other side has {disputeDays} days to dispute it.</p>
    </form>
  );
}
