import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ADMIN_APP = join(ROOT, "layers/admin/app");

const WITHOUT_TOAST = new Set([
  "layers/admin/app/components/SystemEvents.vue eventsRetryAll",
  "layers/admin/app/components/SystemEvents.vue eventsRetryOne",
  "layers/admin/app/composables/useMediaCropEditor.ts setMediaFraming",
]);

const CALL = /(?<![\w$.])runAction\(\s*([A-Za-z_$][\w$]*)/g;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

function scriptOf(file: string): string {
  const source = readFileSync(file, "utf-8");
  if (!file.endsWith(".vue")) return source;
  return /<script[^>]*>([\s\S]*?)<\/script>/.exec(source)?.[1] ?? "";
}

function restOfBlock(script: string, from: number): string {
  let depth = 0;
  for (let i = from; i < script.length; i += 1) {
    const char = script[i];
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth < 0) return script.slice(from, i);
    }
  }
  return script.slice(from);
}

function wrapperBody(script: string, before: string): string | null {
  const name = /([A-Za-z_$][\w$]*)\(\(\) =>\s*$/.exec(before)?.[1];
  if (name === undefined) return null;
  const declaration = new RegExp(`function\\s+${name}\\s*\\([^)]*\\)[^{]*\\{`).exec(script);
  return declaration === null ? null : restOfBlock(script, declaration.index + declaration[0].length);
}

interface CallSite { key: string; hasToast: boolean }

function callSites(): CallSite[] {
  const sites: CallSite[] = [];
  for (const file of walk(ADMIN_APP)) {
    if (!/\.(ts|vue)$/.test(file) || file.endsWith(".test.ts")) continue;
    const script = scriptOf(file);
    for (const match of script.matchAll(CALL)) {
      const before = script.slice(0, match.index);
      if (before.trimEnd().endsWith("function")) continue;
      const rest = wrapperBody(script, before) ?? restOfBlock(script, match.index + match[0].length);
      sites.push({ key: `${relative(ROOT, file)} ${match[1]}`, hasToast: rest.includes("toastUnexpected(") });
    }
  }
  return sites;
}

describe("runAction call sites in the admin", () => {
  const sites = callSites();

  it("finds the call sites", () => {
    expect(sites.length).toBeGreaterThan(40);
  });

  it("surfaces an unexpected failure after every call", () => {
    const missing = sites.filter((site) => !site.hasToast && !WITHOUT_TOAST.has(site.key)).map((site) => site.key);
    expect(missing).toEqual([]);
  });

  it("lists no call site that already surfaces an unexpected failure", () => {
    const listedButHandled = sites.filter((site) => site.hasToast && WITHOUT_TOAST.has(site.key)).map((site) => site.key);
    expect(listedButHandled).toEqual([]);
  });

  it("lists only call sites that exist", () => {
    const keys = new Set(sites.map((site) => site.key));
    expect([...WITHOUT_TOAST].filter((key) => !keys.has(key))).toEqual([]);
  });
});
