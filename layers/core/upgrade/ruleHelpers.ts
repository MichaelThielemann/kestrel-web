import { join } from "node:path";
import { isArrayExpression, isAstNode, parseTs, stringValue, walk } from "@michaelthielemann/kestrel-upgrade/codemods";
import type { AstNode } from "@michaelthielemann/kestrel-upgrade/codemods";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import type { Edit, Finding, RuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import type { PresetOptions } from "../pipelines/checkPreset";
import { namedExportArray, unwrapTsWrapper } from "./edits";
import { layerProjectData } from "./load";

export function docsAnchor(anchor: string): string {
  return `docs/consuming-kestrel-web.md#${anchor}`;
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

export const LAYER_PACKAGE = "@michaelthielemann/kestrel-web";
export const LAYER_MAJOR = 3;
export const LAYER_RANGE = `^${LAYER_MAJOR}.0.0`;

/**
 * The major a semver range of the layer pins, read from its leading number after an optional `^`, `~`, `=` or
 * `v`, so `^3`, `3.x` and an exact `3.0.1` all count; `undefined` for a range that names no leading major, such
 * as `link:`, `workspace:`, `latest` or `>=3.0.0`.
 */
export function layerMajorOf(range: string): number | undefined {
  const match = /^\s*[\^~=v]*\s*(\d+)(?:[.\s]|$)/.exec(range);
  return match ? Number(match[1]) : undefined;
}

/** The declared range of `@michaelthielemann/kestrel-web` in the project's `package.json`, `undefined` when the dependency is missing or the file cannot be read. */
export function layerPackageRange(ctx: FileReadable): string | undefined {
  const source = ctx.readFile(packageJsonPath(ctx));
  if (source === undefined) return undefined;
  const escaped = LAYER_PACKAGE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`"${escaped}"\\s*:\\s*"([^"]*)"`).exec(source)?.[1];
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

/** Whether `shared/model.ts`'s `features` statically resolves to include `"delivery"` (the feature `presetModuleConfig()` always maps to `@michaelthielemann/kestrel-delivery-static`). */
export function deliveryEnabled(ctx: FileReadable): boolean {
  const file = findFeaturesArrayFile(ctx);
  const source = file === undefined ? undefined : ctx.readFile(file);
  const features = source === undefined ? undefined : namedExportArray(source, "features");
  if (source === undefined || features === undefined) return false;
  return resolvedArrayValues(source, features).includes("delivery");
}

export function autoFinding(id: string, rule: string, where: Finding["where"], message: string, suggestion: string, edits: Edit[], docs: string): Finding {
  return { id, rule, severity: "error", tier: "source", where, message, suggestion, fix: { kind: "auto", edits }, docs };
}

export function manualFinding(id: string, rule: string, where: Finding["where"], message: string, suggestion: string, docs: string): Finding {
  return { id, rule, severity: "error", tier: "source", where, message, suggestion, fix: { kind: "manual" }, docs };
}
