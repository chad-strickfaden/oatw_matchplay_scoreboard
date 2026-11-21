import { NextResponse, type NextRequest } from "next/server";
import { authConfig, ensurePlayer, memberCheck } from "@/auth/server";
import { completeLogin, LOGIN_COOKIE, SESSION_COOKIE, SESSION_TTL_SECONDS } from "@/auth/login";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const config = authConfig();
  if (config.mode === "off") return NextResponse.redirect(new URL("/", config.baseUrl));

  const q = req.nextUrl.searchParams;
  const result = await completeLogin({
    config,
    sso: q.get("sso"),
    sig: q.get("sig"),
    stateCookie: req.cookies.get(LOGIN_COOKIE)?.value,
    nowMs: Date.now(),
    isMember: memberCheck(config),
    ensurePlayer,
  });

  if (!result.ok) {
    const res = NextResponse.redirect(new URL(`/login/error?reason=${result.reason}`, config.baseUrl));
    res.cookies.delete(LOGIN_COOKIE);
    return res;
  }
  const res = NextResponse.redirect(new URL("/", config.baseUrl));
  res.cookies.delete(LOGIN_COOKIE);
  res.cookies.set(SESSION_COOKIE, result.sessionCookie, {
    httpOnly: true, sameSite: "lax", secure: config.secureCookies, path: "/", maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}
