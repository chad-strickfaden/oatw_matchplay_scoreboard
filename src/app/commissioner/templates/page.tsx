import Link from "next/link";
import { requireCommissionerViewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { listTemplates } from "@/db/templates";
import { MAX_TEMPLATE_LENGTH, renderTemplate, TEMPLATES } from "@/domain/messages";
import { SiteNav } from "../../SiteNav";
import { templateAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Message templates | OATW Belt Tracker" };

export default async function TemplatesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const viewer = await requireCommissionerViewer();
  const sp = await searchParams;
  const templates = listTemplates(getDb());

  return (
    <main>
      <SiteNav current="commissioner" viewer={viewer} />
      <h2>Message templates</h2>
      <p className="meta"><Link href="/commissioner">← Commissioner panel</Link></p>
      {sp.error && <p className="notice error" role="alert">{sp.error}</p>}
      {sp.ok && <p className="notice ok">{sp.ok === "reset" ? "Back to the default wording." : "Template saved."}</p>}
      <p className="meta">
        These are the copy-and-paste blocks the site offers for the Discourse thread. Words in {"{braces}"} are filled in for each
        message. Discourse formatting such as **bold** works. Every change goes in the audit log.
      </p>

      {templates.map((t) => {
        const spec = TEMPLATES[t.id];
        return (
          <section className="panel" key={t.id} id={t.id}>
            <h3>{spec.label} {t.edited && <span className="badge dim">Edited</span>}</h3>
            <p className="meta">{spec.shown}</p>
            <form action={templateAction} className="reportform templateform">
              <input type="hidden" name="id" value={t.id} />
              <label className="field">
                <span>Wording</span>
                <textarea name="body" defaultValue={t.body} rows={6} maxLength={MAX_TEMPLATE_LENGTH} required />
              </label>
              <p className="meta">
                You can use:{" "}
                {Object.entries(spec.placeholders).map(([k, what], i) => (
                  <span key={k}>{i > 0 && "; "}<code>{`{${k}}`}</code> {what}</span>
                ))}
              </p>
              <p className="meta">How the saved wording reads with example names:</p>
              <pre>{renderTemplate(t.body, spec.sample)}</pre>
              <div className="actions">
                <button type="submit" className="button">Save</button>
                {t.edited && <button type="submit" name="reset" value="1" formNoValidate className="button ghost">Reset to default</button>}
              </div>
            </form>
          </section>
        );
      })}
    </main>
  );
}
