import nodemailer from "nodemailer";
import { loadAuthConfig } from "@/auth/config";
import { getDb } from "@/db/client";
import { flushOutbox, queueDefenseReminders, type Mailer } from "@/db/notify";
import { getBoard } from "@/db/queries";

export interface MailConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
  baseUrl: string;
}

/** Null when email is not set up: OATW_SMTP_USER, OATW_SMTP_PASSWORD and OATW_BASE_URL are all needed. */
export function loadMailConfig(env: Record<string, string | undefined> = process.env): MailConfig | null {
  const user = env.OATW_SMTP_USER?.trim();
  // Google shows an app password in groups of four; the spaces are not part of it.
  const password = env.OATW_SMTP_PASSWORD?.replace(/\s+/g, "");
  const baseUrl = env.OATW_BASE_URL?.trim();
  if (!user || !password || !baseUrl) return null;
  return {
    host: env.OATW_SMTP_HOST?.trim() || "smtp.gmail.com",
    port: Number(env.OATW_SMTP_PORT) || 465,
    user, password, baseUrl,
    from: env.OATW_MAIL_FROM?.trim() || `OATW Match Play <${user}>`,
  };
}

export function smtpMailer(c: MailConfig): Mailer {
  const transport = nodemailer.createTransport({ host: c.host, port: c.port, secure: c.port === 465, requireTLS: c.port !== 465, auth: { user: c.user, pass: c.password } });
  return { send: async (m) => { await transport.sendMail({ from: c.from, to: m.to, subject: m.subject, text: m.text }); } };
}

const EVERY_MS = 60_000;

/** Once a minute: queue any defense reminders that are due, then send what is waiting. */
export function startMailTick() {
  const config = loadMailConfig();
  const g = globalThis as { __oatwMailTick?: ReturnType<typeof setInterval> };
  if (loadAuthConfig().demoPasscode) {
    console.log("[mail] This is the demo site, so no notifications are sent.");
    return;
  }
  if (!config) {
    console.log("[mail] Email is not set up (OATW_SMTP_USER, OATW_SMTP_PASSWORD, OATW_BASE_URL), so no notifications are sent.");
    return;
  }
  if (g.__oatwMailTick) return;
  const mailer = smtpMailer(config);
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const db = getDb();
      const now = new Date();
      queueDefenseReminders(db, getBoard(db, now), now);
      const { sent, failed } = await flushOutbox(db, mailer, { baseUrl: config.baseUrl, now });
      if (sent || failed) console.log(`[mail] sent ${sent}, failed ${failed}`);
    } catch (e) {
      console.error("[mail] tick failed:", e instanceof Error ? e.message : e);
    } finally {
      busy = false;
    }
  };
  g.__oatwMailTick = setInterval(tick, EVERY_MS);
  g.__oatwMailTick.unref?.();
  console.log(`[mail] Sending notifications as ${config.user}.`);
}
