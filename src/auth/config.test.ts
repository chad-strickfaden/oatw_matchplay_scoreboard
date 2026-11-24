import { describe, expect, it } from "vitest";
import { loadAuthConfig } from "./config";

const real = {
  OATW_AUTH: "discourse", OATW_BASE_URL: "https://oatw.example.com/", OATW_SESSION_SECRET: "x".repeat(32),
  DISCOURSE_URL: "https://board.example.com/", DISCOURSE_SSO_SECRET: "sso", DISCOURSE_API_KEY: "key",
};

describe("loadAuthConfig", () => {
  it("defaults to off", () => {
    expect(loadAuthConfig({}).mode).toBe("off");
  });
  it("rejects an unknown mode", () => {
    expect(() => loadAuthConfig({ OATW_AUTH: "magic" })).toThrow(/off, fake or discourse/);
  });
  it("fake mode points the provider back at this app and is refused in production", () => {
    const c = loadAuthConfig({ OATW_AUTH: "fake" });
    expect(c.discourseUrl).toBe("http://localhost:3000/dev/discourse");
    expect(c.secureCookies).toBe(false);
    expect(() => loadAuthConfig({ OATW_AUTH: "fake", NODE_ENV: "production" })).toThrow(/production/);
  });
  it("discourse mode needs every secret and a long session secret", () => {
    expect(() => loadAuthConfig({ OATW_AUTH: "discourse" })).toThrow(/DISCOURSE_SSO_SECRET/);
    expect(() => loadAuthConfig({ ...real, OATW_SESSION_SECRET: "short" })).toThrow(/32/);
    const c = loadAuthConfig(real);
    expect(c).toMatchObject({
      mode: "discourse", baseUrl: "https://oatw.example.com", discourseUrl: "https://board.example.com",
      group: "OhioAgainstTheWorld", apiUsername: "system", secureCookies: true,
    });
  });
  it("trusts the proxy as Commissioner only when asked, and only with login off", () => {
    expect(loadAuthConfig({}).trustProxyCommissioner).toBe(false);
    expect(loadAuthConfig({ OATW_TRUST_PROXY_COMMISSIONER: "true" }).trustProxyCommissioner).toBe(true);
    expect(loadAuthConfig({ OATW_TRUST_PROXY_COMMISSIONER: "yes" }).trustProxyCommissioner).toBe(false);
    expect(loadAuthConfig({ OATW_AUTH: "fake", OATW_TRUST_PROXY_COMMISSIONER: "true" }).trustProxyCommissioner).toBe(false);
  });
});
