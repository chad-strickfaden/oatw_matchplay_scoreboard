"use client";

import { useActionState } from "react";
import { submitReport, type ReportState } from "./actions";

interface Props {
  challengeId: number;
  side0: string;
  side1: string;
  isTitle: boolean;
  today: string;
  minDate: string;
  /** null when every player must confirm before points post. */
  disputeDays: number | null;
}

const empty: ReportState = { errors: {}, values: { playedOn: "", result: "", margin: "", course: "", forfeit: "" } };

export function ReportForm({ challengeId, side0, side1, isTitle, today, minDate, disputeDays }: Props) {
  const [state, action, pending] = useActionState(submitReport, empty);
  const { errors, values } = state;
  const err = (k: keyof typeof errors) => (errors[k] ? <p className="field-error" role="alert">{errors[k]}</p> : null);

  return (
    <form action={action} className="reportform">
      <input type="hidden" name="challengeId" value={challengeId} />
      {errors.form && <p className="notice error" role="alert">{errors.form}</p>}

      <fieldset>
        <legend>Result</legend>
        <label className="choice"><input type="radio" name="result" value="side0" defaultChecked={values.result === "side0"} required /> {side0} won</label>
        <label className="choice"><input type="radio" name="result" value="side1" defaultChecked={values.result === "side1"} /> {side1} won</label>
        <label className="choice"><input type="radio" name="result" value="halved" defaultChecked={values.result === "halved"} /> Halved</label>
        {err("result")}
      </fieldset>

      <label className="field">
        <span>Date played</span>
        <input type="date" name="playedOn" required min={minDate} max={today} defaultValue={values.playedOn || today} />
        {err("playedOn")}
      </label>

      <label className="field">
        <span>Margin <em>(optional)</em></span>
        <input type="text" name="margin" maxLength={20} placeholder="2&1, 1 up…" defaultValue={values.margin} />
        {err("margin")}
      </label>

      <label className="field">
        <span>Course <em>(optional)</em></span>
        <input type="text" name="course" maxLength={80} defaultValue={values.course} />
        {err("course")}
      </label>

      <label className="choice">
        <input type="checkbox" name="forfeit" value="forfeit" defaultChecked={values.forfeit === "forfeit"} /> Ended by forfeit
      </label>

      <label className="field">
        <span>Scorecard photo {isTitle ? <strong>(required for a title match)</strong> : <em>(optional)</em>}</span>
        <input type="file" name="scorecard" accept="image/jpeg,image/png,image/webp,image/heic" />
        {err("scorecard")}
        {Object.keys(errors).length > 0 && <small>Choose the photo again if you had one selected.</small>}
      </label>

      <button type="submit" className="button" disabled={pending}>{pending ? "Sending…" : "Submit result"}</button>
      <p className="meta">
        {disputeDays === null
          ? "The other player(s) must confirm before any points post."
          : `It posts right away. The other side has ${disputeDays} days to dispute it.`}
      </p>
    </form>
  );
}
