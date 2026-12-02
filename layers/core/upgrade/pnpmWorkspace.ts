import { join } from "node:path";
import { packageJsonPath } from "./ruleHelpers";

interface FileReadable {
  root: string;
  readFile(file: string): string | undefined;
}

interface Line {
  start: number;
  end: number;
  text: string;
  indent: number;
  content: boolean;
}

/** A key of a block-style YAML mapping, with what follows its colon and the lines of its indented body. */
export interface YamlKey {
  key: string;
  inline: string;
  line: number;
  /** Offset right after the key's last body line (or after the key line when it has no body). */
  end: number;
  /** The key line and its body, as written. */
  text: string;
}

/** The direct entries of a block-style YAML node: mapping keys and sequence items, and the indentation they use. */
export interface YamlBody {
  keys: YamlKey[];
  items: string[];
  indent: string | undefined;
}

export const WORKSPACE_FILE = "pnpm-workspace.yaml";
export const LOCKFILE = "pnpm-lock.yaml";

const KEY_LINE = /^(?:'((?:[^']|'')*)'|"((?:[^"\\]|\\.)*)"|([^\s'"#-][^#]*?|-[^\s#][^#]*?))\s*:(?:\s+(.*?))?\s*$/;
const ITEM_LINE = /^-(?:\s+(.*?))?\s*$/;

function linesOf(source: string): Line[] {
  const out: Line[] = [];
  let start = 0;
  while (start < source.length) {
    const newline = source.indexOf("\n", start);
    const end = newline === -1 ? source.length : newline + 1;
    const raw = source.slice(start, newline === -1 ? source.length : newline).replace(/\r$/, "");
    const text = start === 0 ? raw.replace(/^\uFEFF/, "") : raw;
    const trimmed = text.trim();
    out.push({ start, end, text, indent: text.length - text.trimStart().length, content: trimmed !== "" && !trimmed.startsWith("#") });
    start = end;
  }
  return out;
}

function withoutComment(value: string): string {
  return value.replace(/(^|\s)#.*$/, "").trim();
}

function unquote(value: string): string {
  const match = /^'((?:[^']|'')*)'$|^"((?:[^"\\]|\\.)*)"$/.exec(value);
  if (match === null) return value;
  return match[1] !== undefined ? match[1].replace(/''/g, "'") : (match[2] ?? "");
}

function bodyEnd(lines: readonly Line[], index: number): { last: number; body: number[] } {
  const own = lines[index];
  const body: number[] = [];
  let last = index;
  if (own === undefined) return { last, body };
  for (let i = index + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line === undefined || !line.content) continue;
    const item = line.indent === own.indent && ITEM_LINE.test(line.text.trimStart());
    if (line.indent <= own.indent && !item) break;
    body.push(i);
    last = i;
  }
  return { last, body };
}

function keyAt(source: string, lines: readonly Line[], index: number): YamlKey | undefined {
  const line = lines[index];
  if (line === undefined || !line.content) return undefined;
  const match = KEY_LINE.exec(line.text.trimStart());
  if (match === null) return undefined;
  const key = match[1] !== undefined ? match[1].replace(/''/g, "'") : (match[2] ?? match[3] ?? "");
  const { last } = bodyEnd(lines, index);
  const end = lines[last]?.end ?? line.end;
  return { key, inline: withoutComment(match[4] ?? ""), line: index, end, text: source.slice(line.start, end) };
}

/** Whether the document's first content line is indented, so its top-level keys cannot be told apart from nested ones. */
export function indentedDocument(source: string): boolean {
  const first = linesOf(source).find((line) => line.content);
  return first !== undefined && first.indent > 0;
}

/** The top-level key `name` of a block-style YAML document, `undefined` when the document has none. */
export function topLevelKey(source: string, name: string): YamlKey | undefined {
  const lines = linesOf(source);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === undefined || !line.content || line.indent !== 0) continue;
    const key = keyAt(source, lines, i);
    if (key?.key === name) return key;
  }
  return undefined;
}

/** The direct mapping keys and sequence items under `parent`, read from its indented body. */
export function bodyOf(source: string, parent: YamlKey): YamlBody {
  const lines = linesOf(source);
  const { body } = bodyEnd(lines, parent.line);
  const first = lines[body[0] ?? -1];
  const keys: YamlKey[] = [];
  const items: string[] = [];
  if (first === undefined) return { keys, items, indent: undefined };
  for (const index of body) {
    const line = lines[index];
    if (line === undefined || line.indent !== first.indent) continue;
    const item = ITEM_LINE.exec(line.text.trimStart());
    if (item !== null) {
      items.push(unquote(withoutComment(item[1] ?? "")));
      continue;
    }
    const key = keyAt(source, lines, index);
    if (key !== undefined) keys.push(key);
  }
  return { keys, items, indent: first.text.slice(0, first.indent) };
}

/**
 * How a project relates to pnpm: `"root"` when its own root holds `pnpm-lock.yaml` or `pnpm-workspace.yaml`,
 * `"nested"` when only `packageManager` in `package.json` names pnpm (its workspace root, if any, lies above it),
 * `undefined` for a project on another package manager.
 */
export function pnpmProjectKind(ctx: FileReadable): "root" | "nested" | undefined {
  if (ctx.readFile(join(ctx.root, LOCKFILE)) !== undefined || ctx.readFile(join(ctx.root, WORKSPACE_FILE)) !== undefined) return "root";
  const manifest = ctx.readFile(packageJsonPath(ctx));
  return manifest !== undefined && /"packageManager"\s*:\s*"pnpm@/.test(manifest) ? "nested" : undefined;
}

/** Every version of `name` a `pnpm-lock.yaml` resolves, read from its package keys (`name@1.2.3`, with or without a leading `/`). */
export function lockfileVersions(lockfile: string, name: string): string[] {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^ {2}['"]?/?${escaped}@(\\d+\\.\\d+\\.\\d+)`, "gm");
  return [...new Set([...lockfile.matchAll(pattern)].map((match) => match[1] ?? ""))];
}

/** Compares two `x.y.z` versions numerically; a negative result means `a` is lower. */
export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Whether the lockfile resolves `name` and every resolved version is `version` or later. */
export function lockfileReaches(lockfile: string | undefined, name: string, version: string): boolean {
  if (lockfile === undefined) return false;
  const versions = lockfileVersions(lockfile, name);
  return versions.length > 0 && versions.every((resolved) => compareVersions(resolved, version) >= 0);
}
