import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { players } from "@/db/schema";
import { COMMISSIONER } from "@/config/people";
import { loadAuthConfig, type AuthConfig } from "./config";
import { fetchGroupMembers, isGroupMember, sameUser } from "./groups";
import { readSession, SESSION_COOKIE } from "./login";
import { signUp, type PlayerStatus } from "@/db/signups";

/** Fake Discourse only: a group member with no players row, for trying the sign-up flow. */
export const FAKE_ROOKIE = "rookie";

export const authConfig = (): AuthConfig => loadAuthConfig();

/** Group membership check for the current mode. */
export function memberCheck(config: AuthConfig) {
  return (username: string) =>
    isGroupMember(username, async () => {
      if (config.mode === "fake") {
        // The fake Discourse's group is the players table plus "rookie", a member who has not
        // signed up yet. The "outsider" user is not in it.
        return [...getDb().select({ u: players.username }).from(players).all().map((r) => r.u), FAKE_ROOKIE];
      }
      return fetchGroupMembers({
        discourseUrl: config.discourseUrl,
        group: config.group,
        apiKey: config.apiKey,
        apiUsername: config.apiUsername,
      });
    });
}

/** A first login is the sign-up; never overwrites what the Commissioner has set. */
export function ensurePlayer(username: string, displayName: string) {
  signUp(getDb(), { username, displayName, now: new Date() });
}

export interface Viewer {
  /** The player's canonical username (as stored), or null when auth is off. */
  username: string | null;
  isCommissioner: boolean;
  /** Approved players can report and challenge. With auth off there is no player, so false. */
  canPlay: boolean;
  /** Null when auth is off or the player row is missing. */
  status: PlayerStatus | null;
}

/**
 * Pages call this first. With auth off, anyone who reaches the page (authentik in front) is let
 * in. Otherwise a valid session is required, or the visitor is sent to log in.
 */
export async function requireViewer(): Promise<Viewer> {
  const config = authConfig();
  if (config.mode === "off") return { username: null, isCommissioner: config.trustProxyCommissioner, canPlay: false, status: null };
  const jar = await cookies();
  const username = readSession(config, jar.get(SESSION_COOKIE)?.value, Date.now());
  if (!username) redirect("/login");
  const stored = getDb().select().from(players).all().find((p) => sameUser(p.username, username));
  const status = (stored?.status as PlayerStatus | undefined) ?? null;
  return { username: stored?.username ?? username, isCommissioner: sameUser(username, COMMISSIONER), canPlay: status === "approved", status };
}


/**
 * For the Commissioner panel. Returns the name to record in the audit log, or sends anyone else
 * away. With login off and OATW_TRUST_PROXY_COMMISSIONER set, the actor is the Commissioner.
 */
export async function requireCommissionerViewer(): Promise<Viewer & { actor: string }> {
  const viewer = await requireViewer();
  if (!viewer.isCommissioner) redirect("/commissioner/denied");
  return { ...viewer, actor: viewer.username ?? COMMISSIONER };
}
