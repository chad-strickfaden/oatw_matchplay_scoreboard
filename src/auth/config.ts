/**
 * Auth settings from environment variables. Secrets never live in the repo.
 *
 *   OATW_AUTH=off        no app login (today: protected by authentik in front)
 *   OATW_AUTH=fake       local fake Discourse for development. In production it is refused unless
 *                        OATW_DEMO_PASSCODE is set: that is the demo site, where a tester types
 *                        the passcode and then picks a name.
 *   OATW_AUTH=discourse  real DiscourseConnect
 */

import { createHmac } from "node:crypto";

export type AuthMode = "off" | "fake" | "discourse";

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export interface AuthConfig {
  mode: AuthMode;
  /** Public URL of this site, used for the callback and for redirects behind a proxy. */
  baseUrl: string;
  sessionSecret: string;
  /** Where DiscourseConnect lives. In fake mode this points back at this app. */
  discourseUrl: string;
  ssoSecret: string;
  apiKey: string;
  apiUsername: string;
  group: string;
  secureCookies: boolean;
  /**
   * Only for OATW_AUTH=off. Treat whoever reaches the site as the Commissioner, because something
   * in front (authentik) already limits it to them. Never set this on a site others can reach.
   */
  trustProxyCommissioner: boolean;
  /** Set only on the demo site (OATW_AUTH=fake with OATW_DEMO_PASSCODE): needed before picking a name. */
  demoPasscode: string | null;
}

type Env = Record<string, string | undefined>;

export function loadAuthConfig(env: Env = process.env): AuthConfig {
  const mode = (env.OATW_AUTH ?? "off") as AuthMode;
  if (!["off", "fake", "discourse"].includes(mode)) {
    throw new ConfigError(`OATW_AUTH must be off, fake or discourse (got "${mode}")`);
  }
  const baseUrl = (env.OATW_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  const base = {
    mode,
    baseUrl,
    group: env.DISCOURSE_GROUP ?? "OhioAgainstTheWorld",
    apiUsername: env.DISCOURSE_API_USERNAME ?? "system",
    secureCookies: baseUrl.startsWith("https://"),
    trustProxyCommissioner: mode === "off" && env.OATW_TRUST_PROXY_COMMISSIONER === "true",
    demoPasscode: null,
  };

  if (mode === "off") {
    return { ...base, sessionSecret: "", discourseUrl: "", ssoSecret: "", apiKey: "" };
  }

  if (mode === "fake") {
    const passcode = env.OATW_DEMO_PASSCODE?.trim();
    if (passcode) {
      if (passcode.length < 8) throw new ConfigError("OATW_DEMO_PASSCODE must be at least 8 characters");
      const secret = env.OATW_SESSION_SECRET ?? "";
      if (secret.length < 32) throw new ConfigError("The demo site needs OATW_SESSION_SECRET of at least 32 characters");
      // The passcode and the session travel over this address.
      if (env.NODE_ENV === "production" && !baseUrl.startsWith("https://")) {
        throw new ConfigError("The demo site needs OATW_BASE_URL set to its public https:// address");
      }
      return {
        ...base,
        demoPasscode: passcode,
        sessionSecret: secret,
        discourseUrl: `${baseUrl}/dev/discourse`,
        // Never the well-known development secret: it would let anyone forge a login past the passcode.
        ssoSecret: createHmac("sha256", secret).update("oatw demo sso").digest("hex"),
        apiKey: "",
      };
    }
    if (env.NODE_ENV === "production") {
      throw new ConfigError("OATW_AUTH=fake is refused in production unless OATW_DEMO_PASSCODE is set (the demo site)");
    }
    return {
      ...base,
      sessionSecret: env.OATW_SESSION_SECRET ?? "dev-only-session-secret",
      discourseUrl: `${baseUrl}/dev/discourse`,
      ssoSecret: env.DISCOURSE_SSO_SECRET ?? "dev-only-sso-secret",
      apiKey: "",
    };
  }

  const missing = ["OATW_BASE_URL", "OATW_SESSION_SECRET", "DISCOURSE_URL", "DISCOURSE_SSO_SECRET", "DISCOURSE_API_KEY"]
    .filter((k) => !env[k]);
  if (missing.length) throw new ConfigError(`OATW_AUTH=discourse needs ${missing.join(", ")}`);
  if ((env.OATW_SESSION_SECRET as string).length < 32) {
    throw new ConfigError("OATW_SESSION_SECRET must be at least 32 characters");
  }
  return {
    ...base,
    sessionSecret: env.OATW_SESSION_SECRET as string,
    discourseUrl: (env.DISCOURSE_URL as string).replace(/\/+$/, ""),
    ssoSecret: env.DISCOURSE_SSO_SECRET as string,
    apiKey: env.DISCOURSE_API_KEY as string,
  };
}
