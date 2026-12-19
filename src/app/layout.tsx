import type { Metadata } from "next";
import localFont from "next/font/local";
import { readTheme } from "@/auth/server";
import "./globals.css";

const barlow = localFont({
  src: [
    { path: "./fonts/barlow-condensed-latin-500-normal.woff2", weight: "500" },
    { path: "./fonts/barlow-condensed-latin-700-normal.woff2", weight: "700" },
    { path: "./fonts/barlow-condensed-latin-800-normal.woff2", weight: "800" },
  ],
  fallback: ["Arial Narrow", "sans-serif"],
});

export const metadata: Metadata = {
  title: "OATW Belt Tracker",
  description: "Ohio Against The World. Net match play. Title belts. Be weird. Be cut throat.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // No saved mode means no attribute, and the stylesheet follows the device.
  const theme = await readTheme();
  return (
    <html lang="en" className={barlow.className} data-theme={theme ?? undefined}>
      <body>{children}</body>
    </html>
  );
}
