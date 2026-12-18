import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { extractNotice, NOTICES_FILE, writeNotices } from "./notices";

const ICONS = fileURLToPath(new URL("../../app/utils/icons.ts", import.meta.url));
const FONT_LICENSE = fileURLToPath(new URL("../../app/assets/fonts/OFL.txt", import.meta.url));

describe("extractNotice", () => {
  it("returns the text of the leading license block", () => {
    expect(extractNotice("/*! @license ISC\nCopyright (c) Someone\n*/\n\nexport const x = 1;")).toBe("@license ISC\nCopyright (c) Someone\n");
  });

  it("returns null without such a block", () => {
    expect(extractNotice("/* plain */\nexport const x = 1;")).toBeNull();
    expect(extractNotice("export const x = 1;")).toBeNull();
  });
});

describe("writeNotices", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "kestrel-notices-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes the icon licenses of the admin layer", async () => {
    expect(await writeNotices(join(dir, "public"), [ICONS])).toBe(true);
    const text = await readFile(join(dir, "public", NOTICES_FILE), "utf8");
    expect(text).toContain("Lucide Icons and Contributors");
    expect(text).toContain("The MIT License (MIT)");
    expect(text).toContain("Cole Bemis");
  });

  it("writes the font licence after the icon licenses, whole", async () => {
    expect(await writeNotices(join(dir, "public"), [ICONS, FONT_LICENSE])).toBe(true);
    const text = await readFile(join(dir, "public", NOTICES_FILE), "utf8");
    expect(text.indexOf("Cole Bemis")).toBeLessThan(text.indexOf("Schibsted-Grotesk Project Authors"));
    expect(text).toContain("SIL OPEN FONT LICENSE Version 1.1");
  });

  it("appends the notices to a file of the same name that is already there, once", async () => {
    const publicDir = join(dir, "public");
    await mkdir(publicDir, { recursive: true });
    await writeFile(join(publicDir, NOTICES_FILE), "Project notices\n");
    await writeNotices(publicDir, [ICONS]);
    const first = await readFile(join(publicDir, NOTICES_FILE), "utf8");
    expect(first.startsWith("Project notices\n\n---\n\n")).toBe(true);
    expect(first).toContain("Lucide Icons and Contributors");
    await writeNotices(publicDir, [ICONS]);
    expect(await readFile(join(publicDir, NOTICES_FILE), "utf8")).toBe(first);
  });

  it("writes nothing when no source carries a notice", async () => {
    const source = join(dir, "plain.ts");
    await writeFile(source, "export const x = 1;");
    expect(await writeNotices(join(dir, "public"), [source, join(dir, "missing.ts")])).toBe(false);
    await expect(readFile(join(dir, "public", NOTICES_FILE))).rejects.toThrow();
  });
});
