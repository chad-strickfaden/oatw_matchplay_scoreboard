import { NextResponse } from "next/server";
import { authConfig } from "@/auth/server";
import { LOGIN_COOKIE, LOGIN_TTL_SECONDS, startLogin } from "@/auth/login";

export const dynamic = "force-dynamic";

export function GET() {
  const config = authConfig();
  if (config.mode === "off") return NextResponse.redirect(new URL("/", config.baseUrl));
  const { redirectUrl, stateCookie } = startLogin(config, Date.now());
  const res = NextResponse.redirect(redirectUrl);
  res.cookies.set(LOGIN_COOKIE, stateCookie, {
    httpOnly: true, sameSite: "lax", secure: config.secureCookies, path: "/", maxAge: LOGIN_TTL_SECONDS,
  });
  return res;
}
