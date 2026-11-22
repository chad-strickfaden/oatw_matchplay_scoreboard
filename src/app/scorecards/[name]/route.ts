import { requireViewer } from "@/auth/server";
import { readScorecard } from "@/storage/scorecards";

export const dynamic = "force-dynamic";

/** Scorecard photos are for signed-in league members only. */
export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  await requireViewer();
  const { name } = await ctx.params;
  const file = readScorecard(name);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
