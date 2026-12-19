import { requireViewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { getOwnProfile } from "@/db/profile";
import { SiteNav } from "../SiteNav";
import { authConfig } from "@/auth/server";
import { resendConfirmationAction, saveProfileAction } from "./actions";

export const dynamic = "force-dynamic";

const MODES = [
  { value: "", label: "Match my device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export default async function Profile({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string; confirmed?: string; resent?: string }> }) {
  const viewer = await requireViewer();
  const sp = await searchParams;
  const profile = viewer.username ? getOwnProfile(getDb(), viewer.username) : null;
  return (
    <main>
      <SiteNav current="profile" viewer={viewer} title="Your profile" />
      {sp.error && <p className="notice error" role="alert">{sp.error}</p>}
      {sp.saved && <p className="notice ok">Saved.</p>}
      {sp.confirmed && <p className="notice ok">Your email address is confirmed. Notifications will go there.</p>}
      {sp.resent && <p className="notice ok">The confirmation email is on its way again.</p>}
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
              {profile.email && (profile.emailConfirmed
                ? <small>This address is confirmed.</small>
                : authConfig().demoPasscode
                  ? <small><strong>Not confirmed.</strong> The demo sends no email, so an address can't be confirmed here.</small>
                  : <small><strong>Not confirmed yet.</strong> We emailed a link to this address. Nothing else is sent there until you open it while signed in.</small>)}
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
          {profile.email && !profile.emailConfirmed && !authConfig().demoPasscode && (
            <form action={resendConfirmationAction}>
              <button type="submit" className="button ghost">Send the confirmation email again</button>
            </form>
          )}
        </section>
      )}
    </main>
  );
}
