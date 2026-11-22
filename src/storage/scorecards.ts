import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const MAX_SCORECARD_BYTES = 10 * 1024 * 1024;

export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

export type ScorecardType = { ext: "jpg" | "png" | "webp" | "heic"; mime: string };

/** Identifies the image from its first bytes. The filename and declared type are never trusted. */
export function sniffImage(b: Uint8Array): ScorecardType | null {
  const at = (i: number, s: string) => s.split("").every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (b[0] === 0x89 && at(1, "PNG\r\n")) return { ext: "png", mime: "image/png" };
  if (at(0, "RIFF") && at(8, "WEBP")) return { ext: "webp", mime: "image/webp" };
  if (at(4, "ftyp") && ["heic", "heix", "mif1", "msf1"].some((brand) => at(8, brand))) {
    return { ext: "heic", mime: "image/heic" };
  }
  return null;
}

export function uploadDir(): string {
  return (
    process.env.OATW_UPLOAD_DIR ??
    join(dirname(process.env.OATW_DB_PATH ?? "./data/oatw.db"), "scorecards")
  );
}

const NAME = /^[a-f0-9]{32}\.(jpg|png|webp|heic)$/;
export const isScorecardName = (n: string) => NAME.test(n);

const MIME: Record<string, string> = {
  jpg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic",
};

/** Validates and stores one photo. Returns the stored file name. */
export function saveScorecard(bytes: Uint8Array, dir = uploadDir()): string {
  if (bytes.length === 0) throw new UploadError("The scorecard file is empty");
  if (bytes.length > MAX_SCORECARD_BYTES) throw new UploadError("The scorecard photo is over 10 MB");
  const type = sniffImage(bytes);
  if (!type) throw new UploadError("The scorecard must be a JPEG, PNG, WebP or HEIC photo");
  mkdirSync(dir, { recursive: true });
  const name = `${randomBytes(16).toString("hex")}.${type.ext}`;
  writeFileSync(join(/*turbopackIgnore: true*/ dir, name), bytes, { flag: "wx" });
  return name;
}

export function deleteScorecard(name: string, dir = uploadDir()) {
  if (!isScorecardName(name)) return;
  try { unlinkSync(join(/*turbopackIgnore: true*/ dir, name)); } catch { /* already gone */ }
}

export function readScorecard(name: string, dir = uploadDir()): { bytes: Buffer; mime: string } | null {
  if (!isScorecardName(name)) return null;
  try {
    return { bytes: readFileSync(join(/*turbopackIgnore: true*/ dir, name)), mime: MIME[name.split(".")[1] ?? ""] ?? "application/octet-stream" };
  } catch {
    return null;
  }
}
