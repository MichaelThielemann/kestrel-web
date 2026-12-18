import { join, relative } from "node:path";
import type { Finding, SourceRule } from "@michaelthielemann/kestrel-upgrade/plugin";
import { docsAnchor, lineOf, sourceFilesUnder } from "./ruleHelpers";

const ADMIN_TOKEN_RENAMES: Readonly<Record<string, string>> = {
  "--color-bg": "--k-bg-canvas",
  "--color-surface": "--k-bg-surface",
  "--color-surface-2": "--k-bg-subtle",
  "--color-rail-bg": "--k-bg-surface",
  "--color-active": "--k-accent-tint",
  "--color-hover": "--k-bg-subtle",
  "--color-text": "--k-text",
  "--color-text-muted": "--k-text-secondary",
  "--color-text-subtle": "--k-text-muted",
  "--color-border": "--k-border",
  "--color-border-strong": "--k-border-strong",
  "--color-control-border": "--k-border-strong",
  "--color-primary": "--k-accent",
  "--color-primary-hover": "--k-accent-hover",
  "--color-primary-text": "--k-accent",
  "--color-primary-solid": "--k-accent",
  "--color-primary-on-fill": "--k-accent",
  "--color-primary-soft": "--k-accent-tint",
  "--color-on-primary": "--k-on-accent",
  "--color-danger": "--k-danger (fills and borders), --k-danger-text (text)",
  "--color-danger-solid": "--k-danger",
  "--color-on-danger": "--k-on-danger",
  "--color-success": "--k-success (fills and borders), --k-success-text (text)",
  "--color-warning": "--k-warning (fills), --k-warning-icon (borders and icons), --k-warning-text (text)",
  "--color-warning-text": "--k-warning-text",
  "--color-highlight": "--k-highlight",
  "--color-on-highlight": "--k-text",
  "--color-focus": "--k-focus-ring",
  "--color-focus-on-fill": "--k-bg-surface",
  "--color-link": "--k-accent",
  "--color-scrim": "--k-overlay",
  "--color-overlay": "--k-media-scrim",
  "--color-on-overlay": "--k-on-media",
  "--color-overlay-edge": "--k-media-edge",
  "--color-overlay-edge-strong": "--k-media-edge-strong",
  "--color-badge-bg": "--k-bg-inverse",
  "--color-badge-text": "--k-on-inverse",
  "--color-canvas": "--k-preview-bg",
  "--color-on-canvas": "--k-preview-text",
  "--color-disabled-bg": "--k-disabled-bg",
  "--color-disabled-text": "--k-disabled-text",
  "--color-disabled-border": "--k-disabled-border",
  "--color-disabled-icon": "--k-disabled-text",
  "--font-sans": "--k-font",
  "--rail-width": "--k-w-rail",
  "--rail-width-collapsed": "--k-w-rail-collapsed",
  "--content-measure": "--k-w-content",
  "--control-height": "--k-h-control",
};

const STYLE_FILE = /\.(css|scss|sass|less|vue)$/;
const ADMIN_ROOT = /\.admin(?:-portal)?(?![\w-])/;
const DECLARATION = /(?<![\w-])(--[a-z0-9-]+)\s*:/g;

/**
 * Stylesheets under `app/` that style the admin root (`.admin`, `.admin-portal`) and set one of the admin's 3.x
 * custom properties: the admin reads only `--k-*` tokens since 4.0, so the override no longer takes effect.
 */
export const adminThemeTokensRule: SourceRule = {
  id: "admin/theme-tokens",
  since: "4.0.0",
  needs: "source",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of sourceFilesUnder(join(ctx.root, "app"), STYLE_FILE)) {
      const source = ctx.readFile(file);
      if (source === undefined || !ADMIN_ROOT.test(source)) continue;
      const hits = [...source.matchAll(DECLARATION)].filter((match) => Object.hasOwn(ADMIN_TOKEN_RENAMES, match[1] ?? ""));
      if (hits.length === 0) continue;
      const relativeFile = relative(ctx.root, file);
      const names = [...new Set(hits.map((match) => match[1] ?? ""))];
      findings.push({
        id: `admin/theme-tokens:${relativeFile}`,
        rule: "admin/theme-tokens",
        severity: "warning",
        tier: "source",
        where: { file },
        message: `${relativeFile} styles the admin root and sets ${hits.map((match) => `${match[1] ?? ""} at line ${lineOf(source, match.index)}`).join(", ")}, which the admin no longer reads`,
        suggestion: names.map((name) => `${name} → ${ADMIN_TOKEN_RENAMES[name] ?? ""}`).join("; "),
        fix: { kind: "manual" },
        docs: docsAnchor("admin-theme-tokens"),
      });
    }
    return findings;
  },
};
