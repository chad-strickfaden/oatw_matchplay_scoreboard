import { describe, expect, it } from "vitest";
import { seal, unseal } from "./seal";

const secret = "s".repeat(32);

describe("sealed cookies", () => {
  it("round-trips until it expires", () => {
    const t = seal(secret, "session", { u: "a" }, 60, 1000);
    expect(unseal(secret, "session", t, 1000)).toEqual({ u: "a" });
    expect(unseal(secret, "session", t, 60_999)).toEqual({ u: "a" });
    expect(unseal(secret, "session", t, 61_000)).toBeNull(); // exactly at expiry
  });

  it("rejects forgeries, other secrets, other purposes and junk", () => {
    const t = seal(secret, "session", { u: "a" }, 60, 0);
    const [body, sig] = t.split(".");
    const forgedBody = Buffer.from(JSON.stringify({ u: "persistentlyoverpar", _p: "session", _x: 99999999 })).toString("base64url");
    expect(unseal(secret, "session", `${forgedBody}.${sig}`, 0)).toBeNull();
    expect(unseal("t".repeat(32), "session", t, 0)).toBeNull();
    expect(unseal(secret, "login", t, 0)).toBeNull(); // a session cookie is not a login state
    expect(unseal(secret, "session", `${body}.${sig}.x`, 0)).toBeNull();
    expect(unseal(secret, "session", `${body}.`, 0)).toBeNull();
    expect(unseal(secret, "session", "garbage", 0)).toBeNull();
    expect(unseal(secret, "session", undefined, 0)).toBeNull();
    expect(unseal(secret, "session", `!!!.${sig}`, 0)).toBeNull();
  });
});
