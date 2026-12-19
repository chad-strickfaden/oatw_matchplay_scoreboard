import { requireViewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { getOwnProfile } from "@/db/profile";
import { SiteNav } from "../SiteNav";
import { saveProfileAction } from "./actions";

export const dynamic = "force-dynamic";

const MODES = [
  { value: "", label: "Match my device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export default async function Profile({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const profile = viewer.username ? getOwnProfile(getDb(), viewer.username) : null;
  return (
    <main>
      <SiteNav current="profile" viewer={viewer} title="Your profile" />
      {sp.error && <p className="notice error" role="alert">{sp.error}</p>}
      {sp.saved && <p className="notice ok">Saved.</p>}
      {!profile ? (
        <p className="notice">Sign-in is switched off on this server, so there is no profile to edit.</p>
      ) : (
        <section className="panel">
          <h3>@{viewer.username}</h3>
          <form action={saveProfileAction} className="reportform">
            <label className="field">
              <span>Email for notifications <em>(optional)</em></span>
              <input type="email" name="email" defaultValue={profile.email} maxLength={254} autoComplete="email" placeholder="you@example.com" />
              <small>Only you and the site see this. You get an email when you are challenged, when a result is reported for your match, and when the Commissioner rules or decides on your sign-up. Clear the box to stop them.</small>
            </label>
            <fieldset>
              <legend>Light or dark</legend>
              <div className="outcome">
                {MODES.map((m) => (
                  <label key={m.value}>
                    <input type="radio" name="theme" value={m.value} defaultChecked={(profile.theme ?? "") === m.value} />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <button type="submit" className="button">Save</button>
          </form>
        </section>
      )}
    </main>
  );
}
