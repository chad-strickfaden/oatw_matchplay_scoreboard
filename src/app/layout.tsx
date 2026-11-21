import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OATW Belt Tracker",
  description: "Ohio Against The World. Net match play. Title belts. Be weird. Be cut throat.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
