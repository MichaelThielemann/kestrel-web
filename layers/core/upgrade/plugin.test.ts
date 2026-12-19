import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { createPersistenceSqlite } from "@michaelthielemann/kestrel-persistence-sqlite/impl";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { PLUGIN_API } from "../../../scripts/kestrel-engine-range.mjs";
import { createLayerPlugin } from "./plugin";

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), "__fixtures__", "site-3.0");
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("the layer's upgrade plugin", () => {
  it("turns a failed nuxt prepare into a load issue instead of throwing, so the source rules still report", async () => {
    const scratch = mkdtempSync(join(tmpdir(), "kestrel-layer-plugin-"));
    dirs.push(scratch);
    mkdirSync(join(scratch, "node_modules", ".bin"), { recursive: true });
    const nuxt = join(scratch, "node_modules", ".bin", "nuxt");
    writeFileSync(nuxt, '#!/bin/sh\necho \'Block "teaser": the field "code" cannot be shown\' >&2\nexit 1\n');
    chmodSync(nuxt, 0o755);
    const result = await createLayerPlugin().load(scratch, scratch, new Map());
    expect(result.project).toBeUndefined();
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.message).toMatch(/^nuxt prepare failed, so the load and boot checks did not run: .*Block "teaser": the field "code" cannot be shown/s);
  });

  it("reports stored link targets outside the allowed schemes and the body that breaks the block schema from the data command's hook", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kestrel-layer-plugin-"));
    dirs.push(dir);
    const db = createPersistenceSqlite({ file: join(dir, "kestrel.db") }, { logger: silentLogger });
    try {
      await db.ensureCollection("pages", { slug__en: "string", body__en: "json" });
      await db.createOne("pages", { id: "p1", slug__en: "home", body__en: [{ type: "hero", props: { heading: "Welcome", cta: { type: "external", url: "javascript:alert(1)" } } }] });
      const plugin = createLayerPlugin();
      const findings = (await plugin.dataFindings?.(db, FIXTURE, undefined)) ?? [];
      expect(findings.map((f) => [f.rule, f.severity])).toEqual([["data/link-target", "error"], ["data/block-body", "warning"]]);
      expect(findings[0]?.message).toContain("p1 (en)");
      expect(findings[1]?.message).toContain("/props/cta/url");
      expect(findings[1]?.message).toContain("p1 (en)");
    } finally {
      db.close();
    }
  });

  it("keeps the link-target findings in the run when the body check cannot run, and reports that it did not", async () => {
    const dir = mkdtempSync(join(tmpdir(), "kestrel-layer-plugin-"));
    dirs.push(dir);
    const project = join(dir, "project");
    cpSync(FIXTURE, project, { recursive: true });
    writeFileSync(join(project, "shared", "field-types.ts"), "throw new Error('broken field types');\n");
    const db = createPersistenceSqlite({ file: join(dir, "kestrel.db") }, { logger: silentLogger });
    try {
      await db.ensureCollection("pages", { slug__en: "string", body__en: "json" });
      await db.createOne("pages", { id: "p1", slug__en: "home", body__en: [{ type: "hero", props: { heading: "Welcome", cta: { type: "external", url: "javascript:alert(1)" } } }] });
      const findings = (await createLayerPlugin().dataFindings?.(db, project, undefined)) ?? [];
      expect(findings.map((f) => [f.id, f.severity])).toEqual([["data/link-target:pages.body", "error"], ["data/block-body:not-checked", "warning"]]);
      expect(findings[1]?.message).toContain("broken field types");
    } finally {
      db.close();
    }
  });

  it("declares plugin API 6, the first that calls its ops hook", () => {
    expect(createLayerPlugin().dataFindings).toBeTypeOf("function");
    expect(createLayerPlugin().ops).toBeTypeOf("function");
    expect(PLUGIN_API).toBe(6);
  });
});
