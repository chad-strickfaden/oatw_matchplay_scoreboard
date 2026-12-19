"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { RuleError } from "@/db/matches";
import { isTheme, resendConfirmation, setOwnProfile } from "@/db/profile";

/** The Light/Dark switch in the header. Stays on the page it was pressed on. */
export async function setThemeAction(f: FormData): Promise<void> {
  const viewer = await requireViewer();
  const theme = f.get("theme");
  if (!viewer.username || !isTheme(theme)) return;
  setOwnProfile(getDb(), { username: viewer.username, theme });
  refresh();
}

export async function saveProfileAction(f: FormData): Promise<void> {
  const viewer = await requireViewer();
  if (!viewer.username) redirect("/profile");
  const theme = f.get("theme");
  const email = f.get("email");
  try {
    setOwnProfile(getDb(), {
      username: viewer.username,
      theme: isTheme(theme) ? theme : null,
      email: typeof email === "string" ? email : "",
    });
  } catch (e) {
    if (e instanceof RuleError) redirect(`/profile?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect("/profile?saved=1");
}

export async function resendConfirmationAction(): Promise<void> {
  const viewer = await requireViewer();
  if (!viewer.username) redirect("/profile");
  try {
    resendConfirmation(getDb(), { username: viewer.username });
  } catch (e) {
    if (e instanceof RuleError) redirect(`/profile?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect("/profile?resent=1");
}
