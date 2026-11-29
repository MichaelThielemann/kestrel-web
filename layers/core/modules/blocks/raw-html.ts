import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse as parseScript } from "@babel/parser";
import { parse as parseSfc } from "vue/compiler-sfc";
import { relativeSource } from "./scan";

/** The folders of each layer whose components render what editors enter: blocks, layouts and collection views. */
export const RAW_HTML_DIRS = ["app/blocks", "app/layouts", "app/components/global"] as const;

/** One place in a `.vue` file that hands a string to the DOM as HTML. */
export interface RawHtmlSink {
  form: string;
  line: number;
}

interface AstNode {
  type: string;
  [key: string]: unknown;
}

const ELEMENT = 1;
const SIMPLE_EXPRESSION = 4;
const DIRECTIVE = 7;

function isAstNode(value: unknown): value is AstNode {
  return typeof value === "object" && value !== null && "type" in value && typeof value.type === "string";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function lineOf(loc: unknown): number {
  if (!isRecord(loc) || !isRecord(loc.start)) return 0;
  return typeof loc.start.line === "number" ? loc.start.line : 0;
}

function templateSinks(node: unknown, out: RawHtmlSink[]): void {
  if (!isRecord(node)) return;
  if (node.type === ELEMENT && Array.isArray(node.props)) {
    for (const prop of node.props) {
      if (!isRecord(prop) || prop.type !== DIRECTIVE) continue;
      const rawName = typeof prop.rawName === "string" ? prop.rawName : `v-${String(prop.name)}`;
      if (prop.name === "html") out.push({ form: "v-html", line: lineOf(prop.loc) });
      const arg = prop.arg;
      if (prop.name === "bind" && isRecord(arg) && arg.type === SIMPLE_EXPRESSION && arg.isStatic === true && arg.content === "innerHTML") out.push({ form: rawName, line: lineOf(prop.loc) });
    }
  }
  if (Array.isArray(node.children)) for (const child of node.children) templateSinks(child, out);
}

function assignsInnerHtml(target: unknown): boolean {
  if (!isAstNode(target) || (target.type !== "MemberExpression" && target.type !== "OptionalMemberExpression")) return false;
  const property = target.property;
  if (!isAstNode(property)) return false;
  if (target.computed === true) return property.type === "StringLiteral" && property.value === "innerHTML";
  return property.type === "Identifier" && property.name === "innerHTML";
}

function scriptSinks(node: unknown, firstLine: number, out: RawHtmlSink[]): void {
  if (Array.isArray(node)) {
    for (const child of node) scriptSinks(child, firstLine, out);
    return;
  }
  if (!isAstNode(node)) return;
  if (node.type === "AssignmentExpression" && assignsInnerHtml(node.left)) out.push({ form: "innerHTML assignment", line: firstLine + lineOf(node.loc) - 1 });
  for (const [key, value] of Object.entries(node)) {
    if (key !== "loc" && typeof value === "object") scriptSinks(value, firstLine, out);
  }
}

/**
 * Where a `.vue` file renders a string as HTML itself: `v-html`, a template binding of `innerHTML`
 * (`:innerHTML`, `v-bind:innerHTML`, `.innerHTML`) and an assignment to an element's `innerHTML` in a
 * `<script>` block. An `innerHTML` key in an object, as `useHead` takes it, is no sink.
 */
export function rawHtmlSinks(source: string): RawHtmlSink[] {
  const { descriptor } = parseSfc(source);
  const sinks: RawHtmlSink[] = [];
  templateSinks(descriptor.template?.ast, sinks);
  for (const block of [descriptor.script, descriptor.scriptSetup]) {
    if (!block) continue;
    let program: unknown;
    try {
      program = parseScript(block.content, { sourceType: "module", plugins: ["typescript"] }).program;
    } catch {
      continue;
    }
    scriptSinks(program, block.loc.start.line, sinks);
  }
  return sinks.sort((a, b) => a.line - b.line);
}

type Lister = (dir: string) => string[];

const listRecursive: Lister = (dir) => readdirSync(dir, { recursive: true, encoding: "utf8" });

function errnoCode(error: unknown): string | undefined {
  return error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
}

/** Every `.vue` file under the {@link RAW_HTML_DIRS} of each layer root, subfolders included. */
export function rawHtmlFiles(layerRoots: readonly string[], list: Lister = listRecursive): string[] {
  const files: string[] = [];
  for (const root of layerRoots) {
    for (const dir of RAW_HTML_DIRS) {
      const absolute = join(root, dir);
      let entries: string[];
      try {
        entries = list(absolute);
      } catch (error) {
        if (errnoCode(error) === "ENOENT") continue;
        throw error;
      }
      for (const entry of entries) if (entry.endsWith(".vue")) files.push(join(absolute, entry));
    }
  }
  return files.sort();
}

/** The build warning for a file that renders HTML itself. */
export function rawHtmlWarning(file: string, rootDir: string, sinks: readonly RawHtmlSink[]): string {
  const places = sinks.map((sink) => `${sink.form} at line ${sink.line}`).join(", ");
  return `${relativeSource(rootDir, file)} renders HTML itself (${places}). The build cannot tell whether that HTML was sanitized, and markup an editor enters would run as script on the site and in the admin preview. Render HTML through <KestrelRichtext :html="…" />, which sanitizes it`;
}

/** One build warning per file under the {@link RAW_HTML_DIRS} of each layer root that renders HTML itself. */
export function rawHtmlWarnings(layerRoots: readonly string[], rootDir: string, read: (path: string) => string = (path) => readFileSync(path, "utf8"), list?: Lister): string[] {
  return rawHtmlFiles(layerRoots, list).flatMap((file) => {
    const sinks = rawHtmlSinks(read(file));
    return sinks.length === 0 ? [] : [rawHtmlWarning(file, rootDir, sinks)];
  });
}
