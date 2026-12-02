import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const NODE_STATEMENT = /\bNode(?:\.js)? v?(\d+)\.(\d+)\b/g;

interface Floor {
  major: number;
  minor: number;
}

function enginesFloor(): Floor {
  const manifest: unknown = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const engines: unknown = typeof manifest === "object" && manifest !== null ? Reflect.get(manifest, "engines") : undefined;
  const range: unknown = typeof engines === "object" && engines !== null ? Reflect.get(engines, "node") : undefined;
  const match = typeof range === "string" ? /^>=(\d+)\.(\d+)\.\d+/.exec(range) : null;
  if (match === null) throw new Error(`engines.node must start with a ">=x.y.z" comparison, got ${JSON.stringify(range)}`);
  return { major: Number(match[1]), minor: Number(match[2]) };
}

function statementsBelow(text: string, floor: Floor): string[] {
  const below: string[] = [];
  for (const match of text.matchAll(NODE_STATEMENT)) {
    const major = Number(match[1]);
    const minor = Number(match[2]);
    if (major < floor.major || (major === floor.major && minor < floor.minor)) below.push(match[0]);
  }
  return below;
}

function documentFiles(): string[] {
  const docs = readdirSync(join(ROOT, "docs")).filter((name) => name.endsWith(".md")).map((name) => join("docs", name));
  return ["README.md", ...docs];
}

describe("Node versions named in the documentation", () => {
  const floor = enginesFloor();

  it("name nothing below the engines.node minimum", () => {
    const stale = documentFiles().flatMap((file) => statementsBelow(readFileSync(join(ROOT, file), "utf8"), floor).map((statement) => `${file}: ${statement}`));
    expect(stale).toEqual([]);
  });

  it("are found in the README and the deployment guide", () => {
    for (const file of ["README.md", join("docs", "deployment.md")]) {
      expect(readFileSync(join(ROOT, file), "utf8")).toMatch(NODE_STATEMENT);
    }
  });

  it("flags a statement below the minimum and passes the minimum itself", () => {
    expect(statementsBelow("Requires Node 22.13 or newer", { major: 22, minor: 18 })).toEqual(["Node 22.13"]);
    expect(statementsBelow("Node.js v20.19 and Node 22.18", { major: 22, minor: 18 })).toEqual(["Node.js v20.19"]);
    expect(statementsBelow("image node:22-alpine and Node 24.0", { major: 22, minor: 18 })).toEqual([]);
  });
});
