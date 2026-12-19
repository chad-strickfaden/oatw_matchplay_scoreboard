import { NextResponse, type NextRequest } from "next/server";
import { authConfig, requireViewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { RuleError } from "@/db/matches";
import { confirmOwnEmail } from "@/db/profile";

export const dynamic = "force-dynamic";

/** The link in the confirmation email. It needs the player's own sign-in, so a mail scanner opening it does nothing. */
export async function GET(req: NextRequest) {
  const viewer = await requireViewer();
  const to = (q: string) => NextResponse.redirect(new URL(`/profile?${q}`, authConfig().baseUrl));
  if (!viewer.username) return to("");
  try {
    confirmOwnEmail(getDb(), { username: viewer.username, token: req.nextUrl.searchParams.get("token") ?? "" });
  } catch (e) {
    if (e instanceof RuleError) return to(`error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  return to("confirmed=1");
}
