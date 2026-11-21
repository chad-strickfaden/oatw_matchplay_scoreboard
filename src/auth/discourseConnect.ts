import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * DiscourseConnect, client side. Discourse is the provider: we send the visitor to
 * <discourse>/session/sso_provider with a signed payload, and Discourse sends them back to
 * `return_sso_url` with a signed payload describing who they are.
 * Signature = hex HMAC-SHA256 of the base64 payload, keyed with the shared secret.
 */

export class SsoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsoError";
  }
}

export function sign(secret: string, base64Payload: string): string {
  return createHmac("sha256", secret).update(base64Payload).digest("hex");
}

function signaturesMatch(expectedHex: string, givenHex: string): boolean {
  const a = Buffer.from(expectedHex, "utf8");
  const b = Buffer.from(givenHex, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Query-string payload -> base64 + signature, ready to put in a URL. */
export function encodePayload(secret: string, fields: Record<string, string>) {
  const sso = Buffer.from(new URLSearchParams(fields).toString(), "utf8").toString("base64");
  return { sso, sig: sign(secret, sso) };
}

/** Verifies the signature, then returns the decoded fields. Throws SsoError if it was tampered with. */
export function decodePayload(secret: string, sso: string, sig: string): Record<string, string> {
  if (!sso || !sig) throw new SsoError("Missing sso or sig");
  if (!signaturesMatch(sign(secret, sso), sig.toLowerCase())) throw new SsoError("Bad signature");
  return Object.fromEntries(new URLSearchParams(Buffer.from(sso, "base64").toString("utf8")));
}

export function buildLoginUrl(args: {
  discourseUrl: string;
  secret: string;
  returnUrl: string;
  nonce: string;
}): string {
  const { sso, sig } = encodePayload(args.secret, {
    nonce: args.nonce,
    return_sso_url: args.returnUrl,
  });
  const url = new URL(`${args.discourseUrl.replace(/\/+$/, "")}/session/sso_provider`);
  url.searchParams.set("sso", sso);
  url.searchParams.set("sig", sig);
  return url.toString();
}

export interface DiscourseIdentity {
  nonce: string;
  username: string;
  name: string;
  externalId: string;
  admin: boolean;
  moderator: boolean;
}

/** Verifies a response from Discourse and pulls out the fields we use. */
export function verifyResponse(secret: string, sso: string, sig: string): DiscourseIdentity {
  const f = decodePayload(secret, sso, sig);
  if (!f.nonce) throw new SsoError("Response has no nonce");
  if (!f.username) throw new SsoError("Response has no username");
  return {
    nonce: f.nonce,
    username: f.username,
    name: f.name || f.username,
    externalId: f.external_id ?? "",
    admin: f.admin === "true",
    moderator: f.moderator === "true",
  };
}
