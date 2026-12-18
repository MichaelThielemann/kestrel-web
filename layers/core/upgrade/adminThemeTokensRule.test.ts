import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { SourceRuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { adminThemeTokensRule } from "./adminThemeTokensRule";

const created: string[] = [];

afterEach(() => {
  while (created.length > 0) rmSync(created.pop()!, { recursive: true, force: true });
});

function projectWith(files: Record<string, string>): SourceRuleContext {
  const root = mkdtempSync(join(tmpdir(), "kestrel-web-admin-tokens-"));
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

describe("adminThemeTokensRule", () => {
  it("warns about an admin override of a 3.x token, naming the line and the token that replaces it", async () => {
    const ctx = projectWith({
      "app/assets/admin-theme.css": ".admin {\n  --color-primary: #7a1f5c;\n  --color-text-muted: #444;\n}\n",
    });
    const findings = await adminThemeTokensRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain("sets --color-primary at line 2");
    expect(findings[0]?.message).toContain("sets --color-text-muted at line 3");
    expect(findings[0]?.suggestion).toContain("--color-primary → --k-accent");
    expect(findings[0]?.suggestion).toContain("--color-text-muted → --k-text-secondary");
    expect(findings[0]?.severity).toBe("warning");
    expect(findings[0]?.fix.kind).toBe("manual");
  });

  it("reports the reads of a field component written for the 3.x admin, and a name without a counterpart", async () => {
    const ctx = projectWith({
      "app/components/ColorField.vue": "<template><span class=\"color-field\" /></template>\n\n<style lang=\"scss\">\n.admin .color-field {\n  display: flex;\n  gap: var(--space-2);\n\n  &__swatch {\n    border: 1px solid var(--color-border);\n    border-radius: var(--radius-md);\n    background: var(--color-surface-2);\n    box-shadow: var(--shadow-sm);\n  }\n}\n</style>\n",
    });
    const findings = await adminThemeTokensRule.check(ctx);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain("reads --space-2 at line 6");
    expect(findings[0]?.message).toContain("reads --color-surface-2 at line 11");
    expect(findings[0]?.suggestion).toContain("--space-2 → --k-space-6");
    expect(findings[0]?.suggestion).toContain("--radius-md → --k-radius-md");
    expect(findings[0]?.suggestion).toContain("--shadow-sm has no counterpart for project components");
  });

  it("reports a registered field component whose scoped style never names the admin root", async () => {
    const component = "<template><span class=\"color-field\" /></template>\n\n<style scoped>\n.color-field {\n  gap: var(--space-2);\n}\n</style>\n";
    const ctx = projectWith({
      "app/components/ColorField.vue": component,
      "app/components/fields/SwatchField.vue": component,
      "app/components/SiteSwatch.vue": component,
      "app/plugins/kestrel-field-types.ts": "import { defineAsyncComponent } from 'vue'\nimport SwatchField from '~/components/fields/SwatchField.vue'\n\nexport default defineNuxtPlugin(() => {\n  registerFieldComponent('color', defineAsyncComponent(() => import('../components/ColorField.vue')))\n  registerFieldComponent('swatch', SwatchField)\n})\n",
    });
    const findings = await adminThemeTokensRule.check(ctx);
    expect(findings.map((finding) => finding.id).sort()).toEqual(["admin/theme-tokens:app/components/ColorField.vue", "admin/theme-tokens:app/components/fields/SwatchField.vue"]);
    expect(findings[0]?.message).toContain("is a registered field component and reads --space-2 at line 5");
  });

  it("is quiet about the site's own tokens, the admin's new tokens and a class that only starts with admin", async () => {
    const ctx = projectWith({
      "app/assets/site.css": ":root {\n  --color-primary: #7a1f5c;\n}\n",
      "app/components/AdminLink.vue": "<style>\n.admin-link { --color-text: red; color: var(--color-primary); }\n</style>\n",
      "app/assets/admin-reads.css": ".admin .note { color: var(--k-text); padding: var(--k-space-6); }\n",
    });
    expect(await adminThemeTokensRule.check(ctx)).toEqual([]);
  });
});
