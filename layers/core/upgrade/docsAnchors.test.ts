import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const GUIDE = resolve(HERE, "..", "..", "..", "docs", "consuming-kestrel-web.md");

function headingSlug(heading: string): string {
  return heading
    .replace(/`/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/ /g, "-");
}

function guideAnchors(): Set<string> {
  const text = readFileSync(GUIDE, "utf8");
  const anchors = new Set<string>();
  for (const match of text.matchAll(/^#{1,6}\s+(.+)$/gm)) anchors.add(headingSlug(match[1] ?? ""));
  for (const match of text.matchAll(/\bid="([^"]+)"/g)) anchors.add(match[1] ?? "");
  return anchors;
}

function ruleSources(): { file: string; source: string }[] {
  return readdirSync(HERE)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => ({ file: name, source: readFileSync(join(HERE, name), "utf8") }));
}

function usedAnchors(): Map<string, string> {
  const used = new Map<string, string>();
  for (const { file, source } of ruleSources()) {
    for (const match of source.matchAll(/docsAnchor\("([^"]+)"\)/g)) used.set(match[1] ?? "", file);
    if (file === "dependentsRules.ts") {
      for (const match of source.matchAll(/const rule = "([^"]+)"/g)) used.set((match[1] ?? "").replace("/", "-"), file);
    }
  }
  return used;
}

describe("upgrade finding documentation links", () => {
  it("collects the anchors the rules link to", () => {
    expect(usedAnchors().size).toBeGreaterThan(30);
  });

  it("resolves every docs anchor of a rule finding to a heading or id of the consuming guide", () => {
    const anchors = guideAnchors();
    const missing = [...usedAnchors()].filter(([anchor]) => !anchors.has(anchor)).map(([anchor, file]) => `${anchor} (${file})`);
    expect(missing).toEqual([]);
  });
});
