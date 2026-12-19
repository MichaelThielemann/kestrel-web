import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { SourceRuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { blockConditionsRule } from "./blockConditionsRule";

const FIXTURE = fileURLToPath(new URL("./__fixtures__/block-conditions", import.meta.url));
const SITE = fileURLToPath(new URL("./__fixtures__/site-3.0", import.meta.url));
const created: string[] = [];

afterEach(() => {
  while (created.length > 0) rmSync(created.pop()!, { recursive: true, force: true });
});

function contextOf(fixture: string): SourceRuleContext {
  const root = mkdtempSync(join(tmpdir(), "kestrel-web-block-conditions-"));
  created.push(root);
  cpSync(fixture, root, { recursive: true });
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

describe("blockConditionsRule", () => {
  it("reports every block prop whose condition the build refuses, one error per prop, with the build's message", async () => {
    const ctx = contextOf(FIXTURE);
    const findings = await blockConditionsRule.check(ctx);
    expect(findings.map((finding) => finding.id)).toEqual(["blocks/condition:teaser.code", "blocks/condition:teaser.price", "blocks/condition:teaser.rows.note"]);
    expect(findings.every((finding) => finding.severity === "error" && finding.tier === "source" && finding.fix.kind === "manual")).toBe(true);
    expect(findings[0]?.message).toBe('Block "teaser": the field "code" cannot be shown, because its condition matches "kind" against /^a\\-b$/, which is not a valid pattern with the u flag. Rewrite the pattern so it is valid with the u flag.');
    expect(findings[1]?.message).toContain('Block "teaser": the required field "price" cannot be checked by the server, because its condition compares "kind" with gt to a string');
    expect(findings[2]?.message).toContain('Block "teaser", field "rows": the field "note" cannot be shown');
    expect(findings[0]?.where.file).toBe(join(ctx.root, "app", "blocks", "Teaser.vue"));
    expect(findings[0]?.docs).toContain("#blocks-condition");
  });

  it("is quiet about blocks whose conditions the build accepts", async () => {
    expect(await blockConditionsRule.check(contextOf(SITE))).toEqual([]);
  });
});
