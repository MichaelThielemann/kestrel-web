import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { SourceRuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { rawHtmlRule } from "./rawHtmlRule";

const created: string[] = [];

afterEach(() => {
  while (created.length > 0) rmSync(created.pop()!, { recursive: true, force: true });
});

function projectWith(files: Record<string, string>): SourceRuleContext {
  const root = mkdtempSync(join(tmpdir(), "kestrel-web-consumer-rules-"));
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

const OLD_PROSE = readFileSync(fileURLToPath(new URL("./__fixtures__/site-3.0/app/blocks/Prose.vue", import.meta.url)), "utf8");
const TEMPLATE_PROSE = readFileSync(fileURLToPath(new URL("../../../packages/create-kestrel/template/app/blocks/Prose.vue", import.meta.url)), "utf8");

describe("rawHtmlRule", () => {
  it("warns about the Prose block earlier projects were created with, naming the file and the line", async () => {
    const ctx = projectWith({ "app/blocks/Prose.vue": OLD_PROSE });
    const findings = await rawHtmlRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.severity).toBe("warning");
    expect(findings[0]?.fix.kind).toBe("manual");
    expect(findings[0]?.message).toContain("app/blocks/Prose.vue renders HTML itself (v-html at line 13)");
    expect(findings[0]?.suggestion).toContain("<KestrelRichtext");
  });

  it("is quiet about the Prose block new projects are created with", async () => {
    expect(await rawHtmlRule.check(projectWith({ "app/blocks/Prose.vue": TEMPLATE_PROSE }))).toEqual([]);
  });

  it("warns about innerHTML bound in a layout's template and assigned in a collection view's script", async () => {
    const ctx = projectWith({
      "app/layouts/default.vue": '<template>\n  <main :innerHTML="banner" />\n</template>\n',
      "app/components/global/NewsList.vue": '<script setup lang="ts">\nconst box = ref()\nonMounted(() => { box.value.innerHTML = props.teaser })\n</script>\n<template><div ref="box" /></template>\n',
    });
    const findings = await rawHtmlRule.check(ctx);
    expect(findings.map((f) => f.where.file?.slice(ctx.root.length + 1)).sort()).toEqual(["app/components/global/NewsList.vue", "app/layouts/default.vue"]);
    expect(findings.map((f) => f.message).join("\n")).toContain(":innerHTML at line 2");
    expect(findings.map((f) => f.message).join("\n")).toContain("innerHTML assignment at line 3");
  });

  it("leaves an innerHTML key in useHead and a v-html outside blocks, layouts and collection views alone", async () => {
    const ctx = projectWith({
      "app/layouts/default.vue": "<script setup lang=\"ts\">\nuseHead({ script: [{ type: 'application/ld+json', innerHTML: '{}' }] })\n</script>\n<template><slot /></template>\n",
      "app/components/Legacy.vue": '<template><div v-html="x" /></template>\n',
    });
    expect(await rawHtmlRule.check(ctx)).toEqual([]);
  });
});
