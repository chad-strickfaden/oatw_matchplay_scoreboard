import { requireViewer } from "@/auth/server";
import { SiteNav } from "../../SiteNav";

export const dynamic = "force-dynamic";

export default async function Denied() {
  const viewer = await requireViewer();
  return (
    <main>
      <SiteNav current="belts" viewer={viewer} />
      <h2>Commissioner only</h2>
      <p className="notice">This page is for the Commissioner.</p>
    </main>
  );
}
