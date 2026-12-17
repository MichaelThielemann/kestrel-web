import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import type { Finding, SourceRule } from "@michaelthielemann/kestrel-upgrade/plugin";
import { docsAnchor } from "./ruleHelpers";

const SOURCE_FILE = /\.(ts|mts|js|mjs|vue)$/;
const SKIP_DIRS = new Set(["node_modules", ".nuxt", ".output", "dist"]);
const READS = /(?<![\w$])(fieldComponents|resolveFieldComponent)(?![\w$])/g;

function walkFiles(dir: string, out: string[]): void {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walkFiles(join(dir, entry.name), out);
    } else if (SOURCE_FILE.test(entry.name)) out.push(join(dir, entry.name));
  }
}

function lineOf(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

/**
 * Project code under `app/` that reads `fieldComponents` or calls `resolveFieldComponent`: both hold only the
 * components registered with `registerFieldComponent` since 4.0, so a lookup of a built-in type finds nothing.
 */
export const fieldRegistryRule: SourceRule = {
  id: "admin/field-registry",
  since: "4.0.0",
  needs: "source",
  check(ctx) {
    const files: string[] = [];
    walkFiles(join(ctx.root, "app"), files);
    const findings: Finding[] = [];
    for (const file of files) {
      const source = ctx.readFile(file);
      if (source === undefined) continue;
      const reads = [...source.matchAll(READS)].map((match) => `${match[1] ?? ""} at line ${lineOf(source, match.index)}`);
      if (reads.length === 0) continue;
      const relativeFile = relative(ctx.root, file);
      findings.push({
        id: `admin/field-registry:${relativeFile}`,
        rule: "admin/field-registry",
        severity: "warning",
        tier: "source",
        where: { file },
        message: `${relativeFile} reads the field component registry (${reads.join(", ")}), which holds only registered components, no built-in one`,
        suggestion: "render a field through <KestrelFieldRenderer>, or use the component of a built-in type directly (KestrelFieldText and its siblings)",
        fix: { kind: "manual" },
        docs: docsAnchor("admin-field-registry"),
      });
    }
    return findings;
  },
};
