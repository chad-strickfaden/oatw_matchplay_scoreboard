import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deleteScorecard, isScorecardName, MAX_SCORECARD_BYTES, readScorecard, saveScorecard, sniffImage, UploadError,
} from "./scorecards";

const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const webp = Uint8Array.from([..."RIFF"].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 0], [..."WEBP"].map((c) => c.charCodeAt(0))));
const heic = Uint8Array.from([0, 0, 0, 24, ..."ftypheic"].map((c) => (typeof c === "string" ? c.charCodeAt(0) : c)));

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "oatw-sc-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("sniffImage", () => {
  it("recognises the four photo types by their bytes", () => {
    expect(sniffImage(jpeg)?.ext).toBe("jpg");
    expect(sniffImage(png)?.ext).toBe("png");
    expect(sniffImage(webp)?.ext).toBe("webp");
    expect(sniffImage(heic)?.ext).toBe("heic");
  });
  it("rejects everything else, including HTML and SVG", () => {
    expect(sniffImage(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(sniffImage(new Uint8Array(0))).toBeNull();
  });
});

describe("saveScorecard", () => {
  it("stores the file under a random name and reads it back", () => {
    const name = saveScorecard(jpeg, dir);
    expect(isScorecardName(name)).toBe(true);
    expect(name.endsWith(".jpg")).toBe(true);
    const got = readScorecard(name, dir);
    expect(got?.mime).toBe("image/jpeg");
    expect([...(got?.bytes ?? [])]).toEqual([...jpeg]);
    expect(saveScorecard(jpeg, dir)).not.toBe(name);
  });
  it("refuses empty, oversized and non-image files", () => {
    expect(() => saveScorecard(new Uint8Array(0), dir)).toThrow(UploadError);
    expect(() => saveScorecard(new TextEncoder().encode("hello"), dir)).toThrow(/JPEG, PNG/);
    const big = new Uint8Array(MAX_SCORECARD_BYTES + 1);
    big.set(jpeg);
    expect(() => saveScorecard(big, dir)).toThrow(/10 MB/);
  });
  it("deletes what it stored", () => {
    const name = saveScorecard(png, dir);
    deleteScorecard(name, dir);
    expect(existsSync(join(dir, name))).toBe(false);
    expect(readScorecard(name, dir)).toBeNull();
  });
  it("only serves names it made, so paths cannot escape", () => {
    expect(readScorecard("../oatw.db", dir)).toBeNull();
    expect(readScorecard("..%2Foatw.db", dir)).toBeNull();
    expect(isScorecardName("0123456789abcdef0123456789abcdef.svg")).toBe(false);
    expect(() => deleteScorecard("../../etc/passwd", dir)).not.toThrow();
  });
});
