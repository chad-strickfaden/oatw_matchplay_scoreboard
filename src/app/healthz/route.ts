import { getDb } from "@/db/client";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export function GET() {
  try {
    getDb().run(sql`select 1`);
    return new Response("ok");
  } catch {
    return new Response("db error", { status: 503 });
  }
}
