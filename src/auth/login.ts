import { randomBytes } from "node:crypto";
import { buildLoginUrl, SsoError, verifyResponse } from "./discourseConnect";
import type { AuthConfig } from "./config";
import { seal, unseal } from "./seal";

export const LOGIN_COOKIE = "oatw_login";
export const SESSION_COOKIE = "oatw_session";
export const LOGIN_TTL_SECONDS = 10 * 60;
export const SESSION_TTL_SECONDS = 24 * 60 * 60;

export const callbackUrl = (config: AuthConfig) => `${config.baseUrl}/auth/callback`;

/** Step 1: where to send the visitor, and the short-lived cookie that remembers our nonce. */
export function startLogin(config: AuthConfig, nowMs: number) {
  const nonce = randomBytes(16).toString("hex");
  return {
    redirectUrl: buildLoginUrl({
      discourseUrl: config.discourseUrl,
      secret: config.ssoSecret,
      returnUrl: callbackUrl(config),
      nonce,
    }),
    stateCookie: seal(config.sessionSecret, "login", { nonce }, LOGIN_TTL_SECONDS, nowMs),
  };
}

export type LoginFailure =
  | "bad_response" //   signature wrong or payload malformed
  | "expired" //        no or expired login state, or nonce mismatch (replay / stale tab)
  | "not_member" //     signed in to Discourse but not in the OATW group
  | "lookup_failed"; // could not reach Discourse to check the group

export type LoginResult =
  | { ok: true; username: string; displayName: string; sessionCookie: string; isDiscourseAdmin: boolean }
  | { ok: false; reason: LoginFailure };

/** Step 2: Discourse sent them back. Verify everything, then issue a session. */
export async function completeLogin(args: {
  config: AuthConfig;
  sso: string | null;
  sig: string | null;
  stateCookie: string | undefined;
  nowMs: number;
  /** Is this username in the OATW group? */
  isMember: (username: string) => Promise<boolean>;
  /** Make sure a players row exists. */
  ensurePlayer: (username: string, displayName: string) => void;
}): Promise<LoginResult> {
  const { config } = args;

  let identity;
  try {
    identity = verifyResponse(config.ssoSecret, args.sso ?? "", args.sig ?? "");
  } catch (e) {
    if (e instanceof SsoError) return { ok: false, reason: "bad_response" };
    throw e;
  }

  const state = unseal(config.sessionSecret, "login", args.stateCookie, args.nowMs);
  if (!state || state.nonce !== identity.nonce) return { ok: false, reason: "expired" };

  let member: boolean;
  try {
    member = await args.isMember(identity.username);
  } catch {
    return { ok: false, reason: "lookup_failed" };
  }
  if (!member) return { ok: false, reason: "not_member" };

  args.ensurePlayer(identity.username, identity.name);
  return {
    ok: true,
    username: identity.username,
    displayName: identity.name,
    isDiscourseAdmin: identity.admin,
    sessionCookie: seal(config.sessionSecret, "session", { u: identity.username }, SESSION_TTL_SECONDS, args.nowMs),
  };
}

/** The signed-in username from a session cookie, or null. */
export function readSession(config: AuthConfig, cookie: string | undefined, nowMs: number): string | null {
  return unseal(config.sessionSecret, "session", cookie, nowMs)?.u ?? null;
}
