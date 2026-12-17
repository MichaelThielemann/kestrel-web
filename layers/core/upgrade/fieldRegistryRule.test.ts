import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { SourceRuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { fieldRegistryRule } from "./fieldRegistryRule";

const created: string[] = [];

afterEach(() => {
  while (created.length > 0) rmSync(created.pop()!, { recursive: true, force: true });
});

function projectWith(files: Record<string, string>): SourceRuleContext {
  const root = mkdtempSync(join(tmpdir(), "kestrel-web-field-registry-"));
  created.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return {
    root,
    scratch: root,
    readFile: (file) => {
      try {
        return readFileSync(file, "utf8");
      } catch {
        return undefined;
      }
    },
    answers: new Map(),
  };
}

describe("fieldRegistryRule", () => {
  it("warns about a read of the registry in a component and a plugin, naming the file and the line", async () => {
    const ctx = projectWith({
      "app/components/Preview.vue": '<script setup lang="ts">\nconst text = resolveFieldComponent("text")\n</script>\n',
      "app/plugins/fields.ts": "export default defineNuxtPlugin(() => {\n  console.log(Object.keys(fieldComponents))\n})\n",
    });
    const findings = await fieldRegistryRule.check(ctx);
    expect(findings.map((f) => f.where.file?.slice(ctx.root.length + 1)).sort()).toEqual(["app/components/Preview.vue", "app/plugins/fields.ts"]);
    expect(findings.map((f) => f.message).join("\n")).toContain("resolveFieldComponent at line 2");
    expect(findings.map((f) => f.message).join("\n")).toContain("fieldComponents at line 2");
    expect(findings.every((f) => f.severity === "warning" && f.fix.kind === "manual")).toBe(true);
    expect(findings[0]?.suggestion).toContain("<KestrelFieldRenderer>");
  });

  it("is quiet about a registration, a longer name and code outside app/", async () => {
    const ctx = projectWith({
      "app/plugins/kestrel-field-types.ts": "export default defineNuxtPlugin(() => {\n  registerFieldComponent('color', ColorField)\n  const myfieldComponents = 1\n})\n",
      "server/utils/fields.ts": "export const x = fieldComponents\n",
      "app/node_modules/pkg/index.js": "fieldComponents\n",
    });
    expect(await fieldRegistryRule.check(ctx)).toEqual([]);
  });
});
