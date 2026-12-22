import Link from "next/link";
import { requireViewer } from "@/auth/server";
import { SiteNav } from "../SiteNav";
import { getGuides } from "./guides";

export const dynamic = "force-dynamic";
export const metadata = { title: "Help | OATW Belt Tracker" };

export default async function HelpPage() {
  const viewer = await requireViewer();
  return (
    <main>
      <SiteNav current="help" viewer={viewer} title="Need a hand?" tag="Less guessing. More golf. Step-by-step help for the stuff you do here." />
      <section className="panel">
        <h2>First match? Start here.</h2>
        <p>Get approved to play, challenge someone if you want to line up a match, play it, then report the result once. The guides below walk you through the actual buttons.</p>
        <p>These instructions follow the current site rules. The demo is just practice: made-up history, no real stakes, and no email.</p>
      </section>
      <nav aria-label="Help topics" className="panel">
        <h2>What do you want to do?</h2>
        <ul className="pick">
          {getGuides().map((guide) => (
            <li key={guide.slug}>
              <Link href={`/help/${guide.slug}`}>
                <strong>{guide.title}</strong>
                <span className="meta">{guide.summary}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <section className="panel">
        <h2>Still stuck? Something feel off?</h2>
        <p>Message the Commissioner on Discourse. Include the page, match or challenge, what you clicked, what you expected, and what happened. Screenshots help. Leave out passcodes, passwords, and private account details.</p>
        <p>Feedback isn't just for bugs. Tell us what's confusing, what you'd change, and whether this is something you'd actually use.</p>
      </section>
    </main>
  );
}
