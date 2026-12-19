import { NextResponse, type NextRequest } from "next/server";
import { decodePayload, encodePayload } from "@/auth/discourseConnect";
import { checkDemoPasscode } from "@/auth/demo";
import { authConfig, FAKE_ROOKIE } from "@/auth/server";
import { getDb } from "@/db/client";
import { players } from "@/db/schema";

export const dynamic = "force-dynamic";

/**
 * FAKE Discourse (OATW_AUTH=fake): development, and the demo site, where OATW_DEMO_PASSCODE has
 * to be typed before a name can be picked. Speaks the same signed DiscourseConnect
 * protocol as the real one, so the app's login code is exercised end to end. It lets you pick
 * who you are; "outsider" is signed in to the fake board but not in the OATW group.
 */
const OUTSIDER = "outsider";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const page = (inner: string, status = 200) =>
  new NextResponse(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>OATW demo sign-in</title>
<body style="font-family:system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem">${inner}</body>`,
    { status, headers: { "content-type": "text/html; charset=utf-8" } },
  );

/** The signed login request this app sent, or a refusal. */
function readRequest(sso: string, sig: string) {
  const config = authConfig();
  if (config.mode !== "fake") return { config, error: new NextResponse("Not found", { status: 404 }) } as const;
  let request: Record<string, string>;
  try {
    request = decodePayload(config.ssoSecret, sso, sig);
  } catch {
    return { config, error: new NextResponse("Bad signature", { status: 400 }) } as const;
  }
  const returnUrl = request.return_sso_url ?? "";
  // Like real Discourse, only send people back to the registered site.
  if (!returnUrl.startsWith(`${config.baseUrl}/`) || !request.nonce) {
    return { config, error: new NextResponse("Unregistered return URL", { status: 400 }) } as const;
  }
  const known = new Set(getDb().select({ u: players.username }).from(players).all().map((r) => r.u));
  const names = [...new Set([...known, FAKE_ROOKIE, OUTSIDER])];
  return { config, nonce: request.nonce, returnUrl, known, names } as const;
}

const label = (u: string, known: Set<string>) =>
  u === OUTSIDER ? " (not in the group)" : u === FAKE_ROOKIE && !known.has(u) ? " (in the group, not signed up yet)" : "";

function signIn(config: { ssoSecret: string }, r: { nonce: string; returnUrl: string; names: string[] }, as: string) {
  const { sso, sig } = encodePayload(config.ssoSecret, {
    nonce: r.nonce,
    external_id: String(r.names.indexOf(as) + 1),
    username: as,
    name: as,
    email: `${as}@example.invalid`,
    admin: "false",
    moderator: "false",
  });
  const back = new URL(r.returnUrl);
  back.searchParams.set("sso", sso);
  back.searchParams.set("sig", sig);
  // 303: the passcode form is a POST, and the callback must be fetched with GET.
  return NextResponse.redirect(back, 303);
}

function passcodeForm(r: { names: string[]; known: Set<string> }, sso: string, sig: string, problem = "", status = 200) {
  const options = r.names.map((u) => `<option value="${esc(u)}">${esc(u)}${label(u, r.known)}</option>`).join("");
  return page(
    `<h1>OATW demo</h1>
<p>This is a demo with made-up results. Type the passcode the Commissioner gave you, then pick whose seat to sit in.</p>
${problem ? `<p role="alert" style="color:#b3261e"><strong>${esc(problem)}</strong></p>` : ""}
<form method="post" style="display:grid;gap:1rem">
<input type="hidden" name="sso" value="${esc(sso)}"><input type="hidden" name="sig" value="${esc(sig)}">
<label>Passcode<br><input type="password" name="passcode" required autocomplete="off" style="font-size:1.1rem;padding:.5rem;width:100%;box-sizing:border-box"></label>
<label>Sign in as<br><select name="as" required style="font-size:1.1rem;padding:.5rem;width:100%">${options}</select></label>
<button type="submit" style="font-size:1.1rem;padding:.6rem">Sign in</button>
</form>`,
    status,
  );
}

export function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const sso = q.get("sso") ?? "", sig = q.get("sig") ?? "";
  const r = readRequest(sso, sig);
  if ("error" in r) return r.error;
  if (r.config.demoPasscode) return passcodeForm(r, sso, sig);

  const as = q.get("as");
  if (as !== null) {
    if (!r.names.includes(as)) return new NextResponse("Unknown user", { status: 400 });
    return signIn(r.config, r, as);
  }
  const links = r.names
    .map((u) => {
      const next = new URLSearchParams({ sso, sig, as: u });
      return `<li><a href="?${esc(next.toString())}">${esc(u)}</a>${label(u, r.known)}</li>`;
    })
    .join("");
  return page(`<h1>Fake Discourse</h1><p>Development only. Sign in as:</p><ul>${links}</ul>`);
}

/** The demo site's passcode form. */
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const field = (k: string) => { const v = form.get(k); return typeof v === "string" ? v : ""; };
  const sso = field("sso"), sig = field("sig");
  const r = readRequest(sso, sig);
  if ("error" in r) return r.error;
  if (!r.config.demoPasscode) return new NextResponse("Not found", { status: 404 });
  const verdict = checkDemoPasscode(r.config.demoPasscode, field("passcode"), Date.now());
  if (verdict === "locked") return passcodeForm(r, sso, sig, "Too many wrong passcodes. Try again in 10 minutes.", 429);
  if (verdict === "wrong") return passcodeForm(r, sso, sig, "That is not the passcode.", 401);
  const as = field("as");
  if (!r.names.includes(as)) return new NextResponse("Unknown user", { status: 400 });
  return signIn(r.config, r, as);
}
