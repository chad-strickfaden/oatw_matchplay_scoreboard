import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Small signed, expiring tokens for cookies (login state and sessions). Not encrypted:
 * contents are readable but cannot be changed. `purpose` stops one kind of cookie
 * being replayed as another.
 */

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

function mac(secret: string, body: string) {
  return createHmac("sha256", secret).update(body).digest();
}

export function seal(
  secret: string,
  purpose: string,
  data: Record<string, string>,
  ttlSeconds: number,
  nowMs: number,
): string {
  const body = b64(JSON.stringify({ ...data, _p: purpose, _x: nowMs + ttlSeconds * 1000 }));
  return `${body}.${b64(mac(secret, body))}`;
}

/** Returns the data, or null if the token is forged, the wrong kind, malformed or expired. */
export function unseal(
  secret: string,
  purpose: string,
  token: string | undefined,
  nowMs: number,
): Record<string, string> | null {
  if (!token) return null;
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return null;
  const expected = mac(secret, body);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const { _p, _x, ...data } = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (_p !== purpose || typeof _x !== "number" || nowMs >= _x) return null;
    return data as Record<string, string>;
  } catch {
    return null;
  }
}
