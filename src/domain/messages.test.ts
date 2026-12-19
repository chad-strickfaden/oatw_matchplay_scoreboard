import { describe, expect, it } from "vitest";
import { matchLabel, mentions, renderTemplate, TEMPLATE_IDS, TEMPLATES, unknownPlaceholders } from "./messages";

describe("message templates", () => {
  it("fills in known placeholders and leaves the rest as typed", () => {
    expect(renderTemplate("{a} vs {b} {nope} {a}", { a: "@x", b: "@y" })).toBe("@x vs @y {nope} @x");
    expect(renderTemplate("{toString}", {})).toBe("{toString}");
  });

  it("every default only uses its own placeholders, and the sample covers them all", () => {
    for (const id of TEMPLATE_IDS) {
      const t = TEMPLATES[id];
      expect(unknownPlaceholders(id, t.default), id).toEqual([]);
      expect(Object.keys(t.sample).sort(), id).toEqual(Object.keys(t.placeholders).sort());
      expect(renderTemplate(t.default, t.sample), id).not.toMatch(/\{\w+\}/);
    }
  });

  it("flags a misspelled placeholder", () => {
    expect(unknownPlaceholders("challenge", "{challenger} vs {opponents}")).toEqual(["challenger"]);
  });

  it("tags players and names the match", () => {
    expect(mentions(["a", "b"])).toBe("@a and @b");
    expect(matchLabel("tag", "alt_shot")).toBe("Tag team match, alternate shot");
    expect(matchLabel("singles", null)).toBe("Singles match");
  });
});
