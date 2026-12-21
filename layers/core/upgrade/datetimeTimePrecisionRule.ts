import { join, relative } from "node:path";
import type { Edit, Finding, SourceRule, SourceRuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { BLOCKS_DIR } from "../modules/blocks/scan";
import { docsAnchor, lineOf, sourceFilesUnder } from "./ruleHelpers";

const RULE = "model/datetime-time-precision";
const CALL = /(?<![\w$])datetimeField\s*\(/g;
const PRECISION_TIME = /["']?precision["']?\s*:\s*["']time["']/;
const COLLECTION_UI_FILES = ["shared/collections-ui.ts", "shared/model.ts"];
const COLLECTION_PRECISION = /precision\s*:\s*["']time["']/g;

function closing(source: string, open: number): number {
  let depth = 0;
  let quote: string | undefined;
  for (let at = open; at < source.length; at += 1) {
    const char = source[at]!;
    if (quote !== undefined) {
      if (char === "\\") at += 1;
      else if (char === quote) quote = undefined;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "(" || char === "{" || char === "[") depth += 1;
    else if (char === ")" || char === "}" || char === "]") {
      depth -= 1;
      if (depth === 0) return at;
    }
  }
  return -1;
}

const PRECISION_PROPERTY = String.raw`["']?precision["']?\s*:\s*["']time["']`;

function withoutPrecision(argument: string): string {
  const inner = argument.slice(1, -1);
  if (new RegExp(`^\\s*${PRECISION_PROPERTY}\\s*,?\\s*$`).test(inner)) return "";
  const kept = inner.replace(new RegExp(`\\s*${PRECISION_PROPERTY}\\s*,`), "").replace(new RegExp(`,\\s*${PRECISION_PROPERTY}`), "");
  return `{${kept}}`;
}

interface Call {
  start: number;
  end: number;
  replacement: string;
}

function timeCalls(source: string): Call[] {
  const calls: Call[] = [];
  for (const match of source.matchAll(CALL)) {
    const open = match.index + match[0].length - 1;
    const close = closing(source, open);
    if (close < 0) continue;
    const argument = source.slice(open + 1, close).trim();
    if (!argument.startsWith("{") || !PRECISION_TIME.test(argument)) continue;
    calls.push({ start: match.index, end: close + 1, replacement: `timeField(${withoutPrecision(argument)})` });
  }
  return calls;
}

function blockFinding(ctx: SourceRuleContext, file: string): Finding | undefined {
  const source = ctx.readFile(file);
  if (source === undefined) return undefined;
  const calls = timeCalls(source);
  if (calls.length === 0) return undefined;
  const shown = relative(ctx.root, file);
  const edits: Edit[] = calls.map((call) => ({ file, start: call.start, end: call.end, text: call.replacement }));
  return {
    id: `${RULE}:${shown}`,
    rule: RULE,
    severity: "error",
    tier: "source",
    where: { file },
    message: `${shown} declares a datetimeField with precision "time" at line ${lineOf(source, calls[0]!.start)}, which kestrel-web removed: the build refuses it`,
    suggestion: "replaces each such call with timeField(), which stores the time of day as the text HH:mm; a template that formats the prop with formatFieldDate(…, \"time\") must call formatFieldTime() instead, and values stored so far must be converted with a content migration",
    fix: { kind: "auto", edits },
    docs: docsAnchor("model-datetime-time-precision"),
  };
}

function collectionFinding(ctx: SourceRuleContext, file: string): Finding | undefined {
  const source = ctx.readFile(file);
  if (source === undefined) return undefined;
  const first = [...source.matchAll(COLLECTION_PRECISION)][0];
  if (first === undefined) return undefined;
  const shown = relative(ctx.root, file);
  return {
    id: `${RULE}:${shown}`,
    rule: RULE,
    severity: "error",
    tier: "source",
    where: { file },
    message: `${shown} sets the option precision "time" on a collection field at line ${lineOf(source, first.index)}, which kestrel-web removed: the server refuses to start with it`,
    suggestion: 'add a field of type "time" to the model, write a content migration that copies the stored value into it as HH:mm text, and drop the old field; the old column holds milliseconds on 1970-01-01 in the site time zone, which a date field cannot carry over to a text column in place',
    fix: { kind: "manual" },
    docs: docsAnchor("model-datetime-time-precision"),
  };
}

/**
 * A date field declared with the removed precision `time`: a block's `datetimeField({ precision: "time" })`, which is
 * rewritten to `timeField()`, and a collection field whose `fieldOverrides` option sets it, which needs a new `time`
 * field and a migration because its storage type changes.
 */
export const datetimeTimePrecisionRule: SourceRule = {
  id: RULE,
  since: "4.0.0",
  needs: "source",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of sourceFilesUnder(join(ctx.root, BLOCKS_DIR), /\.vue$/)) {
      const found = blockFinding(ctx, file);
      if (found !== undefined) findings.push(found);
    }
    for (const name of COLLECTION_UI_FILES) {
      const found = collectionFinding(ctx, join(ctx.root, name));
      if (found !== undefined) findings.push(found);
    }
    return findings;
  },
};
