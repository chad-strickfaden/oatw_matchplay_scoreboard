"use client";

import { useActionState, useState } from "react";
import { submitChallenge, type ChallengeState } from "./actions";

export interface BeltOption {
  id: string;
  name: string;
  /** Display names of the holders, or null when the belt is vacant. */
  holders: string[] | null;
  tag: boolean;
}
export interface PlayerOption {
  username: string;
  displayName: string;
}

const empty: ChallengeState = {
  errors: {},
  values: { belt: "", format: "singles", partner: "", opp1: "", opp2: "", url: "", postedOn: "" },
};

export function ChallengeForm({ belts, players, today, urlOptional }: { belts: BeltOption[]; players: PlayerOption[]; today: string; urlOptional: boolean }) {
  const [state, action, pending] = useActionState(submitChallenge, empty);
  const { errors, values } = state;
  const [belt, setBelt] = useState(values.belt);
  const [format, setFormat] = useState(values.format || "singles");

  const chosen = belts.find((b) => b.id === belt);
  const effective = chosen ? (chosen.tag ? "tag" : "singles") : format;
  const pairs = effective !== "singles";
  const fixedOpponents = chosen?.holders ?? null;
  const err = (k: keyof typeof errors) => (errors[k] ? <p className="field-error" role="alert">{errors[k]}</p> : null);

  const select = (name: string, value: string, label: string) => (
    <label className="field">
      <span>{label}</span>
      <select name={name} defaultValue={value} required>
        <option value="" disabled>Choose…</option>
        {players.map((p) => <option key={p.username} value={p.username}>{p.displayName}</option>)}
      </select>
      {err(name as keyof typeof errors)}
    </label>
  );

  const post = (
    <>
      <label className="field">
        <span>Link to your Discourse post</span>
        <input type="url" name="url" required={!urlOptional} placeholder="https://…" defaultValue={values.url} />
        {err("url")}
        {!urlOptional && <small>Post the challenge on the board and tag them first.</small>}
      </label>
      <label className="field">
        <span>Date posted</span>
        <input type="date" name="postedOn" required max={today} defaultValue={values.postedOn || today} />
        {err("postedOn")}
      </label>
    </>
  );

  return (
    <form action={action} className="reportform">
      {errors.form && <p className="notice error" role="alert">{errors.form}</p>}

      <label className="field">
        <span>What's on the line</span>
        <select name="belt" value={belt} onChange={(e) => setBelt(e.target.value)}>
          <option value="">Just a ranked match</option>
          {belts.map((b) => (
            <option key={b.id} value={b.id}>{b.name}{b.holders ? ` (held by ${b.holders.join(" & ")})` : " (vacant)"}</option>
          ))}
        </select>
        {err("belt")}
      </label>

      {!chosen && (
        <label className="field">
          <span>Match type</span>
          <select name="format" value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="singles">Singles</option>
            <option value="dual">Dual challenge (2 vs 2)</option>
            <option value="tag">Tag team</option>
          </select>
          {err("format")}
        </label>
      )}

      {effective === "tag" && (
        <label className="field">
          <span>Format {chosen ? <strong>(your pick)</strong> : <em>(optional)</em>}</span>
          <select name="tagFormat" defaultValue="" required={chosen !== undefined}>
            <option value="">{chosen ? "Choose…" : "Not decided"}</option>
            <option value="best_ball">Best ball</option>
            <option value="alt_shot">Alternate shot</option>
          </select>
        </label>
      )}

      {pairs && select("partner", values.partner, "Your partner")}
      {fixedOpponents ? (
        <p className="meta">You are challenging <strong>{fixedOpponents.join(" & ")}</strong>, who hold it.</p>
      ) : (
        <>
          {select("opp1", values.opp1, pairs ? "First opponent" : "Who are you challenging?")}
          {pairs && select("opp2", values.opp2, "Second opponent")}
        </>
      )}

      {urlOptional ? (
        <details open={Boolean(errors.url || errors.postedOn || values.url)}>
          <summary>Already posted it on the board? <em>(optional)</em></summary>
          {post}
        </details>
      ) : post}
      {urlOptional && <p className="meta">They will see it here. After you post it, you get text to paste into the Discourse thread if you want it there too.</p>}

      <button type="submit" className="button" disabled={pending}>{pending ? "Sending…" : "Post challenge"}</button>
    </form>
  );
}
