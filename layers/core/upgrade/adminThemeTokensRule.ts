import { dirname, join, relative, resolve } from "node:path";
import type { Finding, SourceRule } from "@michaelthielemann/kestrel-upgrade/plugin";
import { docsAnchor, lineOf, sourceFilesUnder } from "./ruleHelpers";

const ADMIN_TOKEN_RENAMES: Readonly<Record<string, string | null>> = {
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
  "--control-icon-size": "--k-h-target-min",
  "--color-lane-1": null,
  "--color-lane-2": null,
  "--color-lane-3": null,
  "--color-lane-4": null,
  "--color-lane-5": null,
  "--color-lane-6": null,
  "--space-1": "--k-space-4",
  "--space-2": "--k-space-6",
  "--space-3": "--k-space-8",
  "--space-4": "--k-space-10",
  "--space-5": "--k-space-16",
  "--space-6": "calc(var(--k-space-16) * 2)",
  "--space-7": "calc(var(--k-space-24) * 2)",
  "--space-8": "calc(var(--k-space-16) * 4)",
  "--text-xs": "--k-text-sm",
  "--text-sm": "--k-text-md",
  "--text-base": "--k-text-md",
  "--text-lg": "--k-text-lg",
  "--text-xl": "--k-text-xl",
  "--text-root": "--k-text-md",
  "--leading-normal": "--k-leading-md",
  "--weight-normal": "--k-weight-regular",
  "--weight-medium": "--k-weight-medium",
  "--weight-bold": "--k-weight-bold",
  "--radius-sm": "--k-radius-sm",
  "--radius-md": "--k-radius-md",
  "--radius-lg": "--k-radius-lg",
  "--radius-full": "--k-radius-full",
  "--shadow-sm": null,
  "--shadow-md": "--k-shadow-popover",
  "--shadow-lg": "--k-shadow-popover",
  "--z-dropdown": "--k-z-dropdown",
  "--z-overlay": "--k-z-overlay",
  "--z-dialog": "--k-z-dialog",
  "--z-popover": "--k-z-popover",
  "--z-toast": "--k-z-toast",
  "--motion-fast": "--k-duration",
  "--motion-base": "--k-duration",
  "--ease-standard": "--k-ease",
};

const STYLE_FILE = /\.(css|scss|sass|less|vue)$/;
const SCRIPT_FILE = /\.(ts|mts|js|mjs|vue)$/;
const REGISTRATION = /registerFieldComponent\(/g;
const DYNAMIC_IMPORT = /import\(\s*["']([^"']+\.vue)["']\s*\)/;
const STATIC_IMPORT = /import\s+([A-Za-z_$][\w$]*)\s+from\s+["']([^"']+\.vue)["']/g;
const ADMIN_ROOT = /\.admin(?:-portal)?(?![\w-])/;
const USE = /(?<![\w-])(--[a-z0-9-]+)(?![\w-])\s*(:)?/g;

function replacement(name: string): string {
  const next = ADMIN_TOKEN_RENAMES[name];
  return next === null || next === undefined ? `${name} has no counterpart for project components` : `${name} → ${next}`;
}

function resolveSpecifier(root: string, from: string, specifier: string): string | undefined {
  if (specifier.startsWith("~/") || specifier.startsWith("@/")) return join(root, "app", specifier.slice(2));
  if (specifier.startsWith("~~/") || specifier.startsWith("@@/")) return join(root, specifier.slice(3));
  if (specifier.startsWith(".")) return resolve(dirname(from), specifier);
  return undefined;
}

function secondArgument(source: string, open: number): string {
  let depth = 0;
  let start = -1;
  for (let index = open; index < source.length; index++) {
    const char = source[index];
    if (char === "(" || char === "[" || char === "{") depth++;
    else if (char === ")" || char === "]" || char === "}") {
      depth--;
      if (depth === 0) return start < 0 ? "" : source.slice(start, index);
    } else if (char === "," && depth === 1) {
      if (start >= 0) return source.slice(start, index);
      start = index + 1;
    }
  }
  return "";
}

function registeredFieldComponents(root: string, readFile: (file: string) => string | undefined): Set<string> {
  const out = new Set<string>();
  for (const file of sourceFilesUnder(join(root, "app"), SCRIPT_FILE)) {
    const source = readFile(file);
    if (source === undefined || !source.includes("registerFieldComponent")) continue;
    const imports = new Map([...source.matchAll(STATIC_IMPORT)].map((match) => [match[1] ?? "", match[2] ?? ""]));
    for (const registration of source.matchAll(REGISTRATION)) {
      const argument = secondArgument(source, registration.index + registration[0].length - 1).trim();
      const specifier = DYNAMIC_IMPORT.exec(argument)?.[1] ?? imports.get(argument);
      const target = specifier === undefined ? undefined : resolveSpecifier(root, file, specifier);
      if (target !== undefined) out.add(target);
    }
  }
  return out;
}

/**
 * Stylesheets under `app/` that style the admin root (`.admin`, `.admin-portal`), and the components a project registers
 * with `registerFieldComponent`, that set or read one of the admin's 3.x custom properties: the admin declares and reads only `--k-*` tokens since 4.0, so an override no longer takes effect
 * and a read gets the public site's value of that name, or none.
 */
export const adminThemeTokensRule: SourceRule = {
  id: "admin/theme-tokens",
  since: "4.0.0",
  needs: "source",
  check(ctx) {
    const findings: Finding[] = [];
    const fieldComponents = registeredFieldComponents(ctx.root, ctx.readFile);
    for (const file of sourceFilesUnder(join(ctx.root, "app"), STYLE_FILE)) {
      const source = ctx.readFile(file);
      const fieldComponent = fieldComponents.has(file);
      if (source === undefined || (!fieldComponent && !ADMIN_ROOT.test(source))) continue;
      const hits = [...source.matchAll(USE)].filter((match) => Object.hasOwn(ADMIN_TOKEN_RENAMES, match[1] ?? ""));
      if (hits.length === 0) continue;
      const relativeFile = relative(ctx.root, file);
      const names = [...new Set(hits.map((match) => match[1] ?? ""))];
      const uses = hits.map((match) => `${match[2] === undefined ? "reads" : "sets"} ${match[1] ?? ""} at line ${lineOf(source, match.index)}`);
      findings.push({
        id: `admin/theme-tokens:${relativeFile}`,
        rule: "admin/theme-tokens",
        severity: "warning",
        tier: "source",
        where: { file },
        message: `${relativeFile} ${fieldComponent ? "is a registered field component" : "styles the admin root"} and ${uses.join(", ")}, which the admin no longer declares`,
        suggestion: names.map(replacement).join("; "),
        fix: { kind: "manual" },
        docs: docsAnchor("admin-theme-tokens"),
      });
    }
    return findings;
  },
};
