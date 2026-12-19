import { beforeEach, describe, expect, it } from "vitest";
import { checkDemoPasscode, resetDemoPasscodeTries } from "./demo";

describe("demo passcode", () => {
  beforeEach(resetDemoPasscodeTries);

  it("accepts the passcode, ignoring spaces around it, and refuses anything else", () => {
    expect(checkDemoPasscode("roost-2027", " roost-2027 ", 0)).toBe("ok");
    expect(checkDemoPasscode("roost-2027", "roost-2026", 0)).toBe("wrong");
    expect(checkDemoPasscode("roost-2027", "", 0)).toBe("wrong");
  });

  it("locks after 20 wrong tries in 10 minutes, even for the right passcode, then opens again", () => {
    for (let i = 0; i < 20; i++) expect(checkDemoPasscode("roost-2027", "x", i)).toBe("wrong");
    expect(checkDemoPasscode("roost-2027", "roost-2027", 1000)).toBe("locked");
    expect(checkDemoPasscode("roost-2027", "roost-2027", 10 * 60_000 + 20)).toBe("ok");
  });
});
