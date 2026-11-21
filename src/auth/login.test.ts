import { describe, expect, it } from "vitest";
import { loadAuthConfig } from "./config";
import { encodePayload } from "./discourseConnect";
import { completeLogin, readSession, startLogin, SESSION_TTL_SECONDS } from "./login";

const config = loadAuthConfig({ OATW_AUTH: "fake" });
const NOW = 1_800_000_000_000;

/** Plays the part of Discourse: reads our request and signs a reply for `username`. */
function discourseReply(redirectUrl: string, username: string, secret = config.ssoSecret, nonceOverride?: string) {
  const req = new URL(redirectUrl).searchParams;
  const asked = JSON.parse(JSON.stringify(Object.fromEntries(new URLSearchParams(Buffer.from(req.get("sso")!, "base64").toString()))));
  return encodePayload(secret, { nonce: nonceOverride ?? asked.nonce, username, name: `Name of ${username}`, external_id: "7" });
}

const members = (list: string[]) => async (u: string) => list.some((m) => m.toLowerCase() === u.toLowerCase());

function attempt(o: {
  username?: string; secret?: string; nonce?: string; dropState?: boolean; at?: number;
  isMember?: (u: string) => Promise<boolean>; created?: string[];
}) {
  const start = startLogin(config, NOW);
  const reply = discourseReply(start.redirectUrl, o.username ?? "wreckhockey", o.secret, o.nonce);
  return completeLogin({
    config, sso: reply.sso, sig: reply.sig,
    stateCookie: o.dropState ? undefined : start.stateCookie,
    nowMs: o.at ?? NOW + 1000,
    isMember: o.isMember ?? members(["wreckhockey"]),
    ensurePlayer: (u, n) => void o.created?.push(`${u}:${n}`),
  });
}

describe("login flow", () => {
  it("sends the visitor to the provider with our callback and a nonce", () => {
    const { redirectUrl } = startLogin(config, NOW);
    expect(redirectUrl.startsWith("http://localhost:3000/dev/discourse/session/sso_provider?")).toBe(true);
    const sso = new URL(redirectUrl).searchParams.get("sso")!;
    const fields = new URLSearchParams(Buffer.from(sso, "base64").toString());
    expect(fields.get("return_sso_url")).toBe("http://localhost:3000/auth/callback");
    expect(fields.get("nonce")).toMatch(/^[0-9a-f]{32}$/);
  });

  it("uses a fresh nonce each time", () => {
    expect(startLogin(config, NOW).stateCookie).not.toBe(startLogin(config, NOW).stateCookie);
  });

  it("signs a member in, creates their player row, and issues a session", async () => {
    const created: string[] = [];
    const r = await attempt({ created });
    expect(r).toMatchObject({ ok: true, username: "wreckhockey", displayName: "Name of wreckhockey" });
    expect(created).toEqual(["wreckhockey:Name of wreckhockey"]);
    if (r.ok) {
      expect(readSession(config, r.sessionCookie, NOW + 2000)).toBe("wreckhockey");
      expect(readSession(config, r.sessionCookie, NOW + 1000 + SESSION_TTL_SECONDS * 1000)).toBeNull();
    }
  });

  it("checks group membership case-insensitively", async () => {
    expect((await attempt({ username: "WreckHockey" })).ok).toBe(true);
  });

  it("turns away a Discourse user who is not in the group, creating nothing", async () => {
    const created: string[] = [];
    expect(await attempt({ username: "outsider", created })).toEqual({ ok: false, reason: "not_member" });
    expect(created).toEqual([]);
  });

  it("rejects a reply signed with the wrong secret", async () => {
    expect(await attempt({ secret: "not-the-secret" })).toEqual({ ok: false, reason: "bad_response" });
  });

  it("rejects a replayed or mismatched nonce, a missing login cookie and an expired login", async () => {
    expect(await attempt({ nonce: "someone-elses-nonce" })).toEqual({ ok: false, reason: "expired" });
    expect(await attempt({ dropState: true })).toEqual({ ok: false, reason: "expired" });
    expect(await attempt({ at: NOW + 11 * 60 * 1000 })).toEqual({ ok: false, reason: "expired" });
  });

  it("rejects a missing sso or sig", async () => {
    const start = startLogin(config, NOW);
    const r = await completeLogin({
      config, sso: null, sig: null, stateCookie: start.stateCookie, nowMs: NOW,
      isMember: members(["x"]), ensurePlayer: () => {},
    });
    expect(r).toEqual({ ok: false, reason: "bad_response" });
  });

  it("fails closed when the membership lookup errors", async () => {
    const created: string[] = [];
    const r = await attempt({ isMember: async () => { throw new Error("discourse down"); }, created });
    expect(r).toEqual({ ok: false, reason: "lookup_failed" });
    expect(created).toEqual([]);
  });

  it("a session cookie is not a login state and vice versa", () => {
    const start = startLogin(config, NOW);
    expect(readSession(config, start.stateCookie, NOW)).toBeNull();
    expect(readSession(config, undefined, NOW)).toBeNull();
    expect(readSession(config, "junk", NOW)).toBeNull();
  });
});
