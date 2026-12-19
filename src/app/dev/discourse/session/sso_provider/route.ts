import { NextResponse, type NextRequest } from "next/server";
import { decodePayload, encodePayload } from "@/auth/discourseConnect";
import { authConfig, FAKE_ROOKIE } from "@/auth/server";
import { getDb } from "@/db/client";
import { players } from "@/db/schema";

export const dynamic = "force-dynamic";

/**
 * FAKE Discourse, development only (OATW_AUTH=fake). Speaks the same signed DiscourseConnect
 * protocol as the real one, so the app's login code is exercised end to end. It lets you pick
 * who you are; "outsider" is signed in to the fake board but not in the OATW group.
 */
const OUTSIDER = "outsider";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function GET(req: NextRequest) {
  const config = authConfig();
  if (config.mode !== "fake") return new NextResponse("Not found", { status: 404 });

  const q = req.nextUrl.searchParams;
  let request: Record<string, string>;
  try {
    request = decodePayload(config.ssoSecret, q.get("sso") ?? "", q.get("sig") ?? "");
  } catch {
    return new NextResponse("Bad signature", { status: 400 });
  }
  const returnUrl = request.return_sso_url ?? "";
  // Like real Discourse, only send people back to the registered site.
  if (!returnUrl.startsWith(`${config.baseUrl}/`) || !request.nonce) {
    return new NextResponse("Unregistered return URL", { status: 400 });
  }

  const known = new Set(getDb().select({ u: players.username }).from(players).all().map((r) => r.u));
  const names = [...new Set([...known, FAKE_ROOKIE, OUTSIDER])];
  const as = q.get("as");
  if (as !== null) {
    if (!names.includes(as)) return new NextResponse("Unknown user", { status: 400 });
    const { sso, sig } = encodePayload(config.ssoSecret, {
      nonce: request.nonce,
      external_id: String(names.indexOf(as) + 1),
      username: as,
      name: as,
      email: `${as}@example.invalid`,
      admin: "false",
      moderator: "false",
    });
    const back = new URL(returnUrl);
    back.searchParams.set("sso", sso);
    back.searchParams.set("sig", sig);
    return NextResponse.redirect(back);
  }

  const links = names
    .map((u) => {
      const next = new URLSearchParams({ sso: q.get("sso") ?? "", sig: q.get("sig") ?? "", as: u });
      return `<li><a href="?${esc(next.toString())}">${esc(u)}</a>${u === OUTSIDER ? " (not in the group)" : u === FAKE_ROOKIE && !known.has(u) ? " (in the group, not signed up yet)" : ""}</li>`;
    })
    .join("");
  return new NextResponse(
    `<!doctype html><meta charset="utf-8"><title>Fake Discourse</title>
<body style="font-family:system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem">
<h1>Fake Discourse</h1><p>Development only. Sign in as:</p><ul>${links}</ul></body>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}
