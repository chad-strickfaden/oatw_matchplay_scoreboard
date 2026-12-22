import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/auth/server";
import { SiteNav } from "../../SiteNav";
import { getGuides } from "../guides";

type Props = { params: Promise<{ slug: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const guide = getGuides().find((g) => g.slug === slug);
  return { title: `${guide?.title ?? "Help not found"} | OATW Belt Tracker` };
}

export default async function GuidePage({ params }: Props) {
  const { slug } = await params;
  const guides = getGuides();
  const guide = guides.find((g) => g.slug === slug);
  if (!guide) notFound();
  const viewer = await requireViewer();
  return (
    <main>
      <SiteNav current="help" viewer={viewer} title={guide.title} tag={guide.summary} />
      <p><Link href="/help">← All help topics</Link></p>
      <section className="panel">
        <h2>Step by step</h2>
        <ol className="help-steps">
          {guide.steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
        <Link href={guide.href} className="button">{guide.action} →</Link>
      </section>
      <section className="panel">
        <h2>If you're stuck</h2>
        <p>{guide.troubleshooting}</p>
      </section>
      <nav className="panel" aria-label="Other help topics">
        <h2>Other things you can do</h2>
        <ul>
          {guides.filter((g) => g.slug !== slug).map((g) => (
            <li key={g.slug}><Link href={`/help/${g.slug}`}>{g.title}</Link></li>
          ))}
        </ul>
      </nav>
    </main>
  );
}
