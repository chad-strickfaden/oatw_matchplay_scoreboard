import type { NextConfig } from "next";

const config: NextConfig = {
  // Small self-contained server for the container image.
  output: "standalone",
  // Native module: keep it out of the bundle.
  serverExternalPackages: ["better-sqlite3"],
  poweredByHeader: false,
  // Dev server behind a proxy (a hosted preview): comma-separated hosts allowed to load dev resources.
  allowedDevOrigins: (process.env.OATW_DEV_ORIGINS ?? "").split(",").filter(Boolean),
  // Scorecard photos come straight off a phone camera.
  experimental: { serverActions: { bodySizeLimit: "12mb" } },
};

export default config;
