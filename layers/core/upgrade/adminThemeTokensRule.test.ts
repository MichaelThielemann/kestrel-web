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
    expect(findings[0]?.message).toContain("--color-primary at line 2");
    expect(findings[0]?.message).toContain("--color-text-muted at line 3");
    expect(findings[0]?.suggestion).toContain("--color-primary → --k-accent");
    expect(findings[0]?.suggestion).toContain("--color-text-muted → --k-text-secondary");
    expect(findings[0]?.severity).toBe("warning");
    expect(findings[0]?.fix.kind).toBe("manual");
  });

  it("is quiet about the site's own tokens, reads of a token and a class that only starts with admin", async () => {
    const ctx = projectWith({
      "app/assets/site.css": ":root {\n  --color-primary: #7a1f5c;\n}\n",
      "app/components/AdminLink.vue": "<style>\n.admin-link { --color-text: red; color: var(--color-primary); }\n</style>\n",
      "app/assets/admin-reads.css": ".admin .note { color: var(--color-text); }\n",
    });
    expect(await adminThemeTokensRule.check(ctx)).toEqual([]);
  });
});
