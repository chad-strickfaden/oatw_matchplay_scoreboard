import { NextResponse } from "next/server";
import { authConfig } from "@/auth/server";
import { SESSION_COOKIE } from "@/auth/login";

export const dynamic = "force-dynamic";

// POST only, so a stray link or image cannot sign someone out.
export function POST() {
  const config = authConfig();
  const res = NextResponse.redirect(new URL("/login/error?reason=signed_out", config.baseUrl), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
