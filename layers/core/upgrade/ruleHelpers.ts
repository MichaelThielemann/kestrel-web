import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isArrayExpression, isAstNode, parseTs, stringValue, walk } from "@michaelthielemann/kestrel-upgrade/codemods";
import type { AstNode } from "@michaelthielemann/kestrel-upgrade/codemods";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import type { RuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import type { PresetOptions } from "../pipelines/checkPreset";
import { namedExportArray, unwrapTsWrapper } from "./edits";
import { layerProjectData } from "./load";

const GUIDE_URL = "https://github.com/MichaelThielemann/kestrel-web/blob";

/** The version of this layer, read from the `package.json` that ships next to `layers/`. */
export function layerVersion(): string {
  const file = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "package.json");
  const { version } = boundaryCast<{ version: string }>(JSON.parse(readFileSync(file, "utf8")), "json");
  return version;
}

/** The link of a finding to a section of the consuming guide in the edition that ships with this layer. */
export function docsAnchor(anchor: string): string {
  return `${GUIDE_URL}/v${layerVersion()}/docs/consuming-kestrel-web.md#${anchor}`;
}

export function presetOptionsCast(ctx: RuleContext): PresetOptions | undefined {
  const data = layerProjectData(ctx.project);
  if (data?.presetOptions === undefined) return undefined;
  return boundaryCast<PresetOptions>(data.presetOptions, "host");
}

interface FileReadable {
  root: string;
  readFile(file: string): string | undefined;
}

export function packageJsonPath(ctx: FileReadable): string {
  return join(ctx.root, "package.json");
}

export function sharedModelFile(ctx: FileReadable): string {
  return join(ctx.root, "shared", "model.ts");
}

export function findFeaturesArrayFile(ctx: FileReadable): string | undefined {
  const candidate = sharedModelFile(ctx);
  return ctx.readFile(candidate) === undefined ? undefined : candidate;
}

export function fileForPipeline(ctx: RuleContext, pipelineName: string): string | undefined {
  return ctx.project.pipelineFiles.find((f) => f.pipelines.includes(pipelineName))?.file;
}

/**
 * Every string `shared/model.ts`'s `features` resolves to, following a spread of a locally-defined array
 * (`[...presetFeatures, "eventsQueue"]`) recursively; a spread of anything else (an imported array, a
 * function call) is left unresolved rather than guessed at.
 */
export function resolvedArrayValues(source: string, array: { elements: readonly AstNode[] }): string[] {
  const values: string[] = [];
  for (const el of array.elements) {
    const value = stringValue(el);
    if (value !== undefined) {
      values.push(value);
      continue;
    }
    if (el.type !== "SpreadElement") continue;
    const arg = el.argument;
    if (!isAstNode(arg) || arg.type !== "Identifier" || typeof arg.name !== "string") continue;
    const spread = namedExportArray(source, arg.name);
    if (spread !== undefined) values.push(...resolvedArrayValues(source, spread));
  }
  return values;
}

const SHARED_MODEL_SOURCE = /(^|\/)shared\/model(\.ts)?$/;

function sharedModelImports(root: AstNode): Set<string> {
  const names = new Set<string>();
  walk(root, (node) => {
    if (node.type !== "ImportDeclaration" || !isAstNode(node.source)) return;
    const from = stringValue(node.source);
    if (from === undefined || !SHARED_MODEL_SOURCE.test(from) || !Array.isArray(node.specifiers)) return;
    for (const specifier of node.specifiers) {
      if (!isAstNode(specifier) || !isAstNode(specifier.imported) || !isAstNode(specifier.local)) continue;
      if (specifier.imported.name === "features" && typeof specifier.local.name === "string") names.add(specifier.local.name);
    }
  });
  return names;
}

function unresolvedElements(source: string, array: { elements: readonly AstNode[] }, fromSharedModel: ReadonlySet<string>, seen: Set<string>): boolean {
  for (const el of array.elements) {
    if (stringValue(el) !== undefined) continue;
    if (el.type !== "SpreadElement") return true;
    const arg = el.argument;
    if (!isAstNode(arg) || arg.type !== "Identifier" || typeof arg.name !== "string") return true;
    if (fromSharedModel.has(arg.name)) continue;
    const spread = seen.has(arg.name) ? undefined : namedExportArray(source, arg.name);
    if (spread === undefined || unresolvedElements(source, spread, fromSharedModel, seen.add(arg.name))) return true;
  }
  return false;
}

/**
 * Whether `source` declares a `features` that `resolvedArrayValues` cannot read completely: its value is no array
 * literal, or an element is neither a string literal nor a spread of an array declared in the file. A spread of the
 * `features` export of `shared/model`, under whatever local name it is imported, counts as read, since that file is
 * read on its own. `false` for a file that declares no
 * `features`.
 */
export function featuresUnreadable(source: string): boolean {
  const root = parseTs(source);
  const fromSharedModel = sharedModelImports(root);
  let unreadable = false;
  walk(root, (node) => {
    if (node.type !== "VariableDeclarator" || !isAstNode(node.id) || node.id.name !== "features") return;
    const array = unwrapTsWrapper(node.init);
    if (array === undefined || !isArrayExpression(array)) {
      unreadable = true;
      return;
    }
    const literal = namedExportArray(source, "features");
    if (literal === undefined || unresolvedElements(source, literal, fromSharedModel, new Set(["features"]))) unreadable = true;
  });
  return unreadable;
}


const SKIPPED_DIRS = new Set(["node_modules", ".nuxt", ".output", "dist"]);

/** Every file below `dir` whose name matches `pattern`, leaving out installed packages and build output; a missing directory yields none. */
export function sourceFilesUnder(dir: string, pattern: RegExp, out: string[] = []): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) sourceFilesUnder(join(dir, entry.name), pattern, out);
    } else if (pattern.test(entry.name)) out.push(join(dir, entry.name));
  }
  return out;
}

/** The 1-based line of `index` in `source`. */
export function lineOf(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}
