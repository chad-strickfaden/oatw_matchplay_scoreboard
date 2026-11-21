/** Group membership from the Discourse API. Needs a read-only key that can list group members. */

export type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export async function fetchGroupMembers(args: {
  discourseUrl: string;
  group: string;
  apiKey: string;
  apiUsername: string;
  fetch?: FetchLike;
  pageSize?: number;
}): Promise<string[]> {
  const doFetch = args.fetch ?? (globalThis.fetch as unknown as FetchLike);
  const base = args.discourseUrl.replace(/\/+$/, "");
  const limit = args.pageSize ?? 100;
  const usernames: string[] = [];

  for (let offset = 0; ; offset += limit) {
    const res = await doFetch(
      `${base}/groups/${encodeURIComponent(args.group)}/members.json?limit=${limit}&offset=${offset}`,
      { headers: { "Api-Key": args.apiKey, "Api-Username": args.apiUsername, Accept: "application/json" } },
    );
    if (!res.ok) throw new Error(`Discourse group lookup failed (${res.status})`);
    const body = (await res.json()) as { members?: { username: string }[]; meta?: { total?: number } };
    const page = body.members ?? [];
    usernames.push(...page.map((m) => m.username));
    const total = body.meta?.total ?? usernames.length;
    if (page.length === 0 || usernames.length >= total) break;
  }
  return usernames;
}

/** Discourse usernames are case-insensitive. */
export const sameUser = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export async function isGroupMember(
  username: string,
  list: () => Promise<string[]>,
): Promise<boolean> {
  return (await list()).some((m) => sameUser(m, username));
}
