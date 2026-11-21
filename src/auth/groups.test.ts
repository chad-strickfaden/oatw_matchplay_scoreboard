import { describe, expect, it } from "vitest";
import { fetchGroupMembers, isGroupMember, type FetchLike } from "./groups";

const args = { discourseUrl: "https://board.example.com/", group: "OhioAgainstTheWorld", apiKey: "K", apiUsername: "system" };

function fakeFetch(all: string[], calls: { url: string; headers?: Record<string, string> }[] = []): FetchLike {
  return async (url, init) => {
    calls.push({ url, headers: init?.headers });
    const u = new URL(url);
    const limit = Number(u.searchParams.get("limit"));
    const offset = Number(u.searchParams.get("offset"));
    return {
      ok: true, status: 200,
      json: async () => ({ members: all.slice(offset, offset + limit).map((username) => ({ username })), meta: { total: all.length, limit, offset } }),
    };
  };
}

describe("fetchGroupMembers", () => {
  it("sends the API key and reads every page", async () => {
    const calls: { url: string; headers?: Record<string, string> }[] = [];
    const names = ["a", "b", "c", "d", "e"];
    const got = await fetchGroupMembers({ ...args, pageSize: 2, fetch: fakeFetch(names, calls) });
    expect(got).toEqual(names);
    expect(calls).toHaveLength(3);
    expect(calls[0]!.url).toBe("https://board.example.com/groups/OhioAgainstTheWorld/members.json?limit=2&offset=0");
    expect(calls[0]!.headers).toMatchObject({ "Api-Key": "K", "Api-Username": "system" });
  });

  it("stops on an empty page and handles an empty group", async () => {
    expect(await fetchGroupMembers({ ...args, fetch: fakeFetch([]) })).toEqual([]);
  });

  it("throws when Discourse errors", async () => {
    const bad: FetchLike = async () => ({ ok: false, status: 403, json: async () => ({}) });
    await expect(fetchGroupMembers({ ...args, fetch: bad })).rejects.toThrow(/403/);
  });
});

describe("isGroupMember", () => {
  it("ignores case, as Discourse usernames do", async () => {
    expect(await isGroupMember("azacofalltrades", async () => ["AZacOfAllTrades"])).toBe(true);
    expect(await isGroupMember("nobody", async () => ["AZacOfAllTrades"])).toBe(false);
  });
});
