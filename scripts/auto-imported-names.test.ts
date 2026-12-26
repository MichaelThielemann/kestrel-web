import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { boundaryCast } from "#kestrel/cast";
import storybook from "../.storybook/main";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LAYERS = ["admin", "core", "public"];

const sourcesIn = (dir: string, recursive: boolean): string[] => {
  try {
    return readdirSync(join(ROOT, dir), { recursive, encoding: "utf8" }).filter((file) => /\.(ts|vue)$/.test(file) && !/\.test\.ts$|\.d\.ts$|__fixtures__/.test(file)).map((file) => `${dir}/${file}`);
  } catch {
    return [];
  }
};

describe("names the build imports by itself", () => {
  it.each(LAYERS)("stand for one function each in layers/%s", (layer) => {
    const files = [...sourcesIn(`layers/${layer}/app/composables`, false), ...sourcesIn(`layers/${layer}/app/utils`, false)];
    const places = new Map<string, string[]>();
    for (const file of files) {
      const names = readFileSync(join(ROOT, file), "utf8").matchAll(/^export (?:async )?(?:function\*?|const|let|class) (\w+)/gm);
      for (const name of new Set([...names].map((match) => match[1] ?? ""))) places.set(name, [...(places.get(name) ?? []), file]);
    }
    expect(places.size).toBeGreaterThan(0);
    expect([...places].filter(([, at]) => at.length > 1)).toEqual([]);
  });
});

describe("the component catalogue", () => {
  it("has a stand-in for every module of the build that the admin imports a value from", async () => {
    const built: unknown = await storybook.viteFinal?.({}, boundaryCast<Parameters<NonNullable<typeof storybook.viteFinal>>[1]>({}, "host"));
    const aliases = aliasesOf(built);
    const wanted = new Set(sourcesIn("layers/admin/app", true).flatMap((file) => [...readFileSync(join(ROOT, file), "utf8").matchAll(/^import (?!type )[^;]*? from ['"](#[\w-]+(?:\/[\w-]+)*)['"]/gm)].map((match) => match[1] ?? "")));
    expect(wanted.size).toBeGreaterThan(5);
    expect([...wanted].filter((module) => !aliases.some((find) => (typeof find === "string" ? find === module : find.test(module))))).toEqual([]);
  });
});

function aliasesOf(config: unknown): Array<string | RegExp> {
  const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
  const alias = isRecord(config) && isRecord(config.resolve) ? config.resolve.alias : undefined;
  if (!Array.isArray(alias)) throw new Error("the catalogue has no list of aliases");
  return alias.flatMap((entry: unknown) => (isRecord(entry) && (typeof entry.find === "string" || entry.find instanceof RegExp) ? [entry.find] : []));
}
