import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import type { Finding, SourceRule, SourceRuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { RAW_HTML_DIRS, rawHtmlSinks } from "../modules/blocks/raw-html";
import { docsAnchor } from "./ruleHelpers";

const VUE_EXTENSION = ".vue";
const SKIP_DIRS = new Set(["node_modules", ".nuxt", ".output", "dist"]);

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
      continue;
    }
    if (entry.name.endsWith(VUE_EXTENSION)) out.push(join(dir, entry.name));
  }
}

function consumerFiles(ctx: SourceRuleContext, dirs: readonly string[]): string[] {
  const out: string[] = [];
  for (const dir of dirs) walkFiles(join(ctx.root, dir), out);
  return out;
}

/**
 * A block, layout or collection view that renders HTML itself (the places `rawHtmlSinks` finds: `v-html`, a
 * template binding of `innerHTML`, an assignment to `innerHTML`, …) instead of through `<KestrelRichtext>`, including the `Prose.vue`
 * block earlier projects were created with. A warning: the file may sanitize the HTML first, which the tool
 * cannot tell.
 */
export const rawHtmlRule: SourceRule = {
  id: "site/raw-html",
  since: "4.0.0",
  needs: "source",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of consumerFiles(ctx, RAW_HTML_DIRS)) {
      const source = ctx.readFile(file);
      if (source === undefined) continue;
      const sinks = rawHtmlSinks(source);
      if (sinks.length === 0) continue;
      const relativeFile = relative(ctx.root, file);
      findings.push({
        id: `site/raw-html:${relativeFile}`,
        rule: "site/raw-html",
        severity: "warning",
        tier: "source",
        where: { file },
        message: `${relativeFile} renders HTML itself (${sinks.map((sink) => `${sink.form} at line ${sink.line}`).join(", ")}); markup an editor enters would run as script on the site and in the admin preview unless it is sanitized first`,
        suggestion: 'render the HTML through <KestrelRichtext :html="…" />, which sanitizes it; for a rich text field, pass the value resolveRichtextLinks() and stripBrokenPageLinks() return, as the Prose block does',
        fix: { kind: "manual" },
        docs: docsAnchor("block-authoring-rules"),
      });
    }
    return findings;
  },
};
