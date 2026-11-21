import type { NextConfig } from "next";

const config: NextConfig = {
  // Small self-contained server for the container image.
  output: "standalone",
  // Native module: keep it out of the bundle.
  serverExternalPackages: ["better-sqlite3"],
  poweredByHeader: false,
};

export default config;
