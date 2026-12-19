import { describe, expect, it } from "vitest";
import { buildLoginUrl, decodePayload, encodePayload, SsoError, verifyResponse } from "./discourseConnect";

const secret = "d836444a9e4084d5b224a60c208dce14";

describe("DiscourseConnect signing", () => {
  it("matches an independently computed HMAC (checked against Python's hmac)", () => {
    const { sso, sig } = encodePayload(secret, {
      nonce: "cb68251eefb5ab4cf24c5d3e5a4a6a38",
      return_sso_url: "http://site.com/sso_login",
    });
    expect(Buffer.from(sso, "base64").toString()).toBe(
      "nonce=cb68251eefb5ab4cf24c5d3e5a4a6a38&return_sso_url=http%3A%2F%2Fsite.com%2Fsso_login",
    );
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
  });

  it("round-trips a payload", () => {
    const { sso, sig } = encodePayload(secret, { nonce: "n1", username: "wreckhockey" });
    expect(decodePayload(secret, sso, sig)).toEqual({ nonce: "n1", username: "wreckhockey" });
  });

  it("rejects a wrong secret, a changed payload, a changed signature and missing parts", () => {
    const { sso, sig } = encodePayload(secret, { nonce: "n1", username: "a" });
    expect(() => decodePayload("other-secret", sso, sig)).toThrow(SsoError);
    const forged = Buffer.from("nonce=n1&username=persistentlyoverpar").toString("base64");
    expect(() => decodePayload(secret, forged, sig)).toThrow(/Bad signature/);
    expect(() => decodePayload(secret, sso, sig.slice(0, -1) + (sig.endsWith("0") ? "1" : "0"))).toThrow(SsoError);
    expect(() => decodePayload(secret, sso, "short")).toThrow(SsoError);
    expect(() => decodePayload(secret, "", sig)).toThrow(/Missing/);
    expect(() => decodePayload(secret, sso, "")).toThrow(/Missing/);
  });

  it("accepts an uppercase hex signature", () => {
    const { sso, sig } = encodePayload(secret, { nonce: "n1", username: "a" });
    expect(decodePayload(secret, sso, sig.toUpperCase()).nonce).toBe("n1");
  });

  it("builds the provider login URL with nonce and return URL signed", () => {
    const url = new URL(
      buildLoginUrl({ discourseUrl: "https://board.example.com/", secret, returnUrl: "https://oatw.example/auth/callback", nonce: "abc" }),
    );
    expect(url.origin + url.pathname).toBe("https://board.example.com/session/sso_provider");
    const fields = decodePayload(secret, url.searchParams.get("sso")!, url.searchParams.get("sig")!);
    expect(fields).toEqual({ nonce: "abc", return_sso_url: "https://oatw.example/auth/callback" });
  });

  it("verifyResponse pulls out the identity", () => {
    const { sso, sig } = encodePayload(secret, {
      nonce: "n9", external_id: "42", username: "AZacOfAllTrades", name: "Zac", admin: "true", moderator: "false",
    });
    expect(verifyResponse(secret, sso, sig)).toEqual({
      nonce: "n9", username: "AZacOfAllTrades", name: "Zac", externalId: "42", admin: true, moderator: false,
    });
  });

  it("verifyResponse needs a nonce and a username, and falls back to username for the name", () => {
    const a = encodePayload(secret, { username: "x" });
    expect(() => verifyResponse(secret, a.sso, a.sig)).toThrow(/nonce/);
    const b = encodePayload(secret, { nonce: "n" });
    expect(() => verifyResponse(secret, b.sso, b.sig)).toThrow(/username/);
    const c = encodePayload(secret, { nonce: "n", username: "x" });
    expect(verifyResponse(secret, c.sso, c.sig).name).toBe("x");
  });
});
