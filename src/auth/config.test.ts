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
    expect(c.demoPasscode).toBeNull();
    expect(() => loadAuthConfig({ OATW_AUTH: "fake", NODE_ENV: "production" })).toThrow(/production/);
  });
  it("the demo site is fake mode in production behind a passcode, with its own signing secret", () => {
    const demo = { OATW_AUTH: "fake", NODE_ENV: "production", OATW_BASE_URL: "https://oatw.example.com", OATW_SESSION_SECRET: "x".repeat(32), OATW_DEMO_PASSCODE: "roost-2027" };
    const c = loadAuthConfig(demo);
    expect(c).toMatchObject({ mode: "fake", demoPasscode: "roost-2027", secureCookies: true, discourseUrl: "https://oatw.example.com/dev/discourse" });
    expect(c.ssoSecret).toHaveLength(64);
    expect(c.ssoSecret).not.toBe("dev-only-sso-secret");
    expect(() => loadAuthConfig({ ...demo, OATW_DEMO_PASSCODE: "short" })).toThrow(/8 characters/);
    expect(() => loadAuthConfig({ ...demo, OATW_SESSION_SECRET: "short" })).toThrow(/32/);
    expect(() => loadAuthConfig({ ...demo, OATW_BASE_URL: undefined })).toThrow(/https/);
    expect(() => loadAuthConfig({ ...demo, OATW_BASE_URL: "http://oatw.example.com" })).toThrow(/https/);
    expect(loadAuthConfig({ ...real, OATW_DEMO_PASSCODE: "roost-2027" }).demoPasscode).toBeNull();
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
