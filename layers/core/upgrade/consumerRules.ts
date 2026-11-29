import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { findCalls, firstArgument, isAstNode, objectProperty, parseTs, propertyKeyName, stringValue, walk } from "@michaelthielemann/kestrel-upgrade/codemods";
import type { AstNode } from "@michaelthielemann/kestrel-upgrade/codemods";
import type { Finding, SourceRule, SourceRuleContext } from "@michaelthielemann/kestrel-upgrade/plugin";
import { parse as parseSfc } from "vue/compiler-sfc";
import { RAW_HTML_DIRS, rawHtmlSinks } from "../modules/blocks/raw-html";
import { deliveryEnabled, docsAnchor, manualFinding } from "./ruleHelpers";

const CONSUMER_APP_EXTENSIONS = [".ts", ".vue"];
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
    if (CONSUMER_APP_EXTENSIONS.some((ext) => entry.name.endsWith(ext))) out.push(join(dir, entry.name));
  }
}

function consumerFiles(ctx: SourceRuleContext, dirs: readonly string[]): string[] {
  const out: string[] = [];
  for (const dir of dirs) walkFiles(join(ctx.root, dir), out);
  return out;
}

function scriptBlocks(source: string, isVue: boolean): string[] {
  if (!isVue) return [source];
  const blocks: string[] = [];
  const pattern = /<script[^>]*>([\s\S]*?)<\/script>/g;
  for (let match = pattern.exec(source); match !== null; match = pattern.exec(source)) blocks.push(match[1] ?? "");
  return blocks;
}

/** One parsed script of a consumer's own code: a `.ts` file, or one `<script>` block of a `.vue` file. */
export interface ConsumerScript {
  file: string;
  root: AstNode;
}

/** Every script under the project's own `dirs` (default `app/`), skipping `node_modules` and build output; a block that does not parse is left out. */
export function consumerScripts(ctx: SourceRuleContext, dirs: readonly string[] = ["app"]): ConsumerScript[] {
  const scripts: ConsumerScript[] = [];
  for (const file of consumerFiles(ctx, dirs)) {
    const source = ctx.readFile(file);
    if (source === undefined) continue;
    for (const block of scriptBlocks(source, file.endsWith(".vue"))) {
      if (block.trim() === "") continue;
      try {
        scripts.push({ file, root: parseTs(block) });
      } catch {
        continue;
      }
    }
  }
  return scripts;
}

function templateExpressionSnippets(source: string): string[] {
  const snippets: string[] = [];
  const bindingPattern = /:[a-zA-Z][\w-]*="((?:[^"\\]|\\.)*)"/g;
  for (let match = bindingPattern.exec(source); match !== null; match = bindingPattern.exec(source)) {
    if (match[1] !== undefined) snippets.push(match[1]);
  }
  const mustachePattern = /\{\{([\s\S]*?)\}\}/g;
  for (let match = mustachePattern.exec(source); match !== null; match = mustachePattern.exec(source)) {
    if (match[1] !== undefined) snippets.push(match[1]);
  }
  return snippets;
}

/** Every script plus every `<template>` binding expression (`:attr="…"`, `{{ … }}`) of a `.vue` file, under the project's own `dirs` (default `app/`); a snippet that does not parse as an expression is left out. */
export function consumerExpressions(ctx: SourceRuleContext, dirs: readonly string[] = ["app"]): ConsumerScript[] {
  const scripts = consumerScripts(ctx, dirs);
  for (const file of consumerFiles(ctx, dirs)) {
    if (!file.endsWith(".vue")) continue;
    const source = ctx.readFile(file);
    if (source === undefined) continue;
    for (const snippet of templateExpressionSnippets(source)) {
      try {
        scripts.push({ file, root: parseTs(snippet) });
      } catch {
        continue;
      }
    }
  }
  return scripts;
}

const OLD_SETTINGS_KEY = "site:settings";
const SETTINGS_KEY_FUNCTIONS = ["refreshNuxtData", "clearNuxtData", "useNuxtData"];

/** `useSiteSettings()` keys its data `site:settings:<locale>`; a caller of one of these three still naming the old, unscoped key never finds or clears it. */
export const settingsKeyRule: SourceRule = {
  id: "site/settings-key",
  needs: "source",
  check(ctx) {
    const findings: Finding[] = [];
    const seen = new Set<string>();
    for (const { file, root } of consumerScripts(ctx)) {
      for (const fn of SETTINGS_KEY_FUNCTIONS) {
        for (const call of findCalls(root, fn)) {
          if (stringValue(firstArgument(call)) !== OLD_SETTINGS_KEY) continue;
          const key = `${file}:${fn}`;
          if (seen.has(key)) continue;
          seen.add(key);
          findings.push(
            manualFinding(
              "site/settings-key",
              "site/settings-key",
              { file },
              `${fn}("site:settings") still names the old, unscoped key; useSiteSettings() now stores it per locale`,
              `use the locale-scoped key, e.g. ${fn}(\`site:settings:\${locale.value}\`)`,
              docsAnchor("site-settings-key"),
            ),
          );
        }
      }
    }
    return findings;
  },
};

const MEDIA_URL_SUBSTRING = "/api/media";

function quasiRaw(node: AstNode): string {
  const value: unknown = node.value;
  if (typeof value !== "object" || value === null || !("raw" in value)) return "";
  return typeof value.raw === "string" ? value.raw : "";
}

function asNode(value: unknown): AstNode | undefined {
  return isAstNode(value) ? value : undefined;
}

function mediaUrlFromId(root: AstNode): boolean {
  let found = false;
  walk(root, (node) => {
    if (found) return;
    if (node.type === "TemplateLiteral" && Array.isArray(node.quasis) && Array.isArray(node.expressions) && node.expressions.length > 0) {
      const raw = node.quasis.filter(isAstNode).map(quasiRaw).join("");
      if (raw.includes(MEDIA_URL_SUBSTRING)) found = true;
      return;
    }
    if (node.type !== "BinaryExpression" || node.operator !== "+") return;
    const left = stringValue(asNode(node.left));
    const right = stringValue(asNode(node.right));
    if ((left !== undefined && left.includes(MEDIA_URL_SUBSTRING)) || (right !== undefined && right.includes(MEDIA_URL_SUBSTRING))) found = true;
  });
  return found;
}

/**
 * A URL for a media file built by hand from an id (`` `/api/media/${id}/file` ``, `"/api/media/" + id`):
 * production serves the export's bucket prefix only, with no `/api` route, so the file 404s once the page
 * carrying it is re-rendered under the static marker. Manual, since the fix is project-specific: read the
 * item's public `path` instead (as `pickImageSources`/`useMediaItem` already do), never build the URL from
 * an id. Scans script blocks and `<template>` binding expressions alike, since this shape is as common in a
 * template attribute as in a computed.
 */
export const mediaUrlFromIdRule: SourceRule = {
  id: "site/media-url-from-id",
  needs: "source",
  check(ctx) {
    const findings: Finding[] = [];
    const seen = new Set<string>();
    for (const { file, root } of consumerExpressions(ctx)) {
      if (!mediaUrlFromId(root) || seen.has(file)) continue;
      seen.add(file);
      findings.push(
        manualFinding(
          "site/media-url-from-id",
          "site/media-url-from-id",
          { file },
          `${relative(ctx.root, file)} builds a media URL from an id (${MEDIA_URL_SUBSTRING}/...); production has no /api route, so the file 404s once the page is exported`,
          `read the item's public path instead (as pickImageSources/useMediaItem do), never build the URL from an id — see consuming-kestrel-web.md §6, "Rendering a non-image file" for a useMediaItem() example`,
          docsAnchor("site-media-url-from-id"),
        ),
      );
    }
    return findings;
  },
};

const KEYED_FETCH_FUNCTIONS = ["useAsyncData", "useFetch"];

function useIdBoundNames(root: AstNode): string[] {
  const names: string[] = [];
  walk(root, (node) => {
    if (node.type !== "VariableDeclarator") return;
    const id = node.id;
    const init = node.init;
    if (!isAstNode(id) || id.type !== "Identifier" || typeof id.name !== "string") return;
    if (!isAstNode(init) || init.type !== "CallExpression") return;
    const callee = init.callee;
    if (isAstNode(callee) && callee.type === "Identifier" && callee.name === "useId") names.push(id.name);
  });
  return names;
}

function referencesAny(node: AstNode, names: readonly string[]): boolean {
  let found = false;
  walk(node, (n) => {
    if (n.type === "Identifier" && typeof n.name === "string" && names.includes(n.name)) found = true;
  });
  return found;
}

function callsUseSiteLocale(node: AstNode): boolean {
  let found = false;
  walk(node, (n) => {
    if (n.type !== "CallExpression") return;
    const callee = n.callee;
    if (isAstNode(callee) && callee.type === "Identifier" && callee.name === "useSiteLocale") found = true;
  });
  return found;
}

function useSiteLocaleBoundNames(root: AstNode): string[] {
  const names: string[] = [];
  walk(root, (node) => {
    if (node.type !== "VariableDeclarator") return;
    const id = node.id;
    const init = node.init;
    if (!isAstNode(id) || id.type !== "Identifier" || typeof id.name !== "string") return;
    if (!isAstNode(init) || init.type !== "CallExpression") return;
    const callee = init.callee;
    if (isAstNode(callee) && callee.type === "Identifier" && callee.name === "useSiteLocale") names.push(id.name);
  });
  return names;
}

function hasWatchOnSiteLocale(call: AstNode, localeNames: readonly string[]): boolean {
  const args = Array.isArray(call.arguments) ? call.arguments.filter(isAstNode) : [];
  for (const arg of args) {
    if (arg.type !== "ObjectExpression") continue;
    const watch = objectProperty(arg, "watch");
    if (watch === undefined) continue;
    if (callsUseSiteLocale(watch)) return true;
    if (localeNames.length > 0 && referencesAny(watch, localeNames)) return true;
  }
  return false;
}

/**
 * A heuristic, report-only check: a fetch key built from a `useId()` value is not deterministic across
 * a client navigation on a static site, and a `watch` on `useSiteLocale()` never fires inside a page —
 * both leave stale or missing data after navigating. Never edits.
 */
export const unstableKeyRule: SourceRule = {
  id: "static/unstable-key",
  needs: "source",
  check(ctx) {
    const findings: Finding[] = [];
    for (const { file, root } of consumerScripts(ctx)) {
      const useIdNames = useIdBoundNames(root);
      const localeNames = useSiteLocaleBoundNames(root);
      const relativeFile = relative(ctx.root, file);
      for (const fn of KEYED_FETCH_FUNCTIONS) {
        for (const call of findCalls(root, fn)) {
          const key = firstArgument(call);
          if (key === undefined) continue;
          const usesUseId = useIdNames.length > 0 && referencesAny(key, useIdNames);
          const watchesLocale = stringValue(key) !== undefined && hasWatchOnSiteLocale(call, localeNames);
          if (!usesUseId && !watchesLocale) continue;
          const reason = usesUseId ? "its key is built from a useId() value, which is not deterministic across a client navigation" : "its key is fixed but watches useSiteLocale(), which never fires inside a page";
          findings.push({
            id: "static/unstable-key",
            rule: "static/unstable-key",
            severity: "info",
            tier: "source",
            where: { file },
            message: `${fn}() in ${relativeFile}: ${reason}`,
            suggestion: "derive the key from the same inputs the data depends on, including the locale, without useId() or a watch on it",
            fix: { kind: "none" },
            docs: docsAnchor("static-unstable-key"),
          });
        }
      }
    }
    return findings;
  },
};

const RESERVED_ROUTE_PREFIXES = ["/api", "/admin", "/media", "/_preview", "/_nuxt"];
const ROUTE_CACHE_KEYS = ["isr", "cache", "swr"];

function isPageRoute(pattern: string): boolean {
  return !RESERVED_ROUTE_PREFIXES.some((prefix) => pattern === prefix || pattern.startsWith(`${prefix}/`));
}

function turnsCachingOn(node: AstNode): boolean {
  return !(node.type === "BooleanLiteral" && node.value === false);
}

/** `isr`/`cache`/`swr` turned on for a page route makes `delivery-static`'s publish fail; the reserved prefixes (`/api`, `/admin`, `/media`, `/_preview`, `/_nuxt`) are never page routes. */
export const routeCacheRule: SourceRule = {
  id: "static/route-cache",
  needs: "source",
  check(ctx) {
    if (!deliveryEnabled(ctx)) return [];
    const source = ctx.readFile(join(ctx.root, "nuxt.config.ts"));
    if (source === undefined) return [];
    const root = parseTs(source);
    const findings: Finding[] = [];
    for (const call of findCalls(root, "defineNuxtConfig")) {
      const options = firstArgument(call);
      const routeRules = options === undefined ? undefined : objectProperty(options, "routeRules");
      if (routeRules === undefined || routeRules.type !== "ObjectExpression") continue;
      const properties = Array.isArray(routeRules.properties) ? routeRules.properties.filter(isAstNode) : [];
      for (const prop of properties) {
        const pattern = propertyKeyName(prop);
        const value = prop.value;
        if (pattern === undefined || !isPageRoute(pattern) || !isAstNode(value) || value.type !== "ObjectExpression") continue;
        const cacheKey = ROUTE_CACHE_KEYS.find((k) => {
          const prop = objectProperty(value, k);
          return prop !== undefined && turnsCachingOn(prop);
        });
        if (cacheKey === undefined) continue;
        findings.push({
          id: `static/route-cache:${pattern}`,
          rule: "static/route-cache",
          severity: "info",
          tier: "source",
          where: { file: join(ctx.root, "nuxt.config.ts"), path: pattern },
          message: `routeRules["${pattern}"] sets "${cacheKey}", but delivery is on and this pattern matches page routes`,
          suggestion: `remove "${cacheKey}" from routeRules["${pattern}"], or scope the pattern to a route delivery-static never publishes`,
          fix: { kind: "none" },
          docs: docsAnchor("static-route-cache"),
        });
      }
    }
    return findings;
  },
};

/**
 * 3.0 changes what an exported page carries, and the first start of the upgraded build re-renders every
 * published page in the background, so nothing needs running by hand. Fires whenever `delivery` is on,
 * regardless of the project's own package.json ranges: the docs' own upgrade steps bump
 * `@michaelthielemann/kestrel-web`'s range before the rest of the migration is done, so gating this on that
 * range going stale the moment it is bumped would hide the note exactly while the migration is still under
 * way — a project's own package.json range says nothing about whether the build has actually started once
 * since.
 */
export const publishAllRule: SourceRule = {
  id: "ops/publish-all",
  needs: "source",
  check(ctx) {
    if (!deliveryEnabled(ctx)) return [];
    return [
      {
        id: "ops/publish-all",
        rule: "ops/publish-all",
        severity: "info",
        tier: "source",
        where: {},
        message: "this upgrade changes what an exported page carries (the static marker, the build id, several page-data keys)",
        suggestion: "nothing to run: the first start of the upgraded build re-renders every published page in the background; System › Static delivery shows the progress",
        fix: { kind: "none" },
        docs: docsAnchor("ops-publish-all"),
      },
    ];
  },
};

const PRIVATE_MEDIA_FIELDS = ["folder", "createdAt", "updatedAt", "variantCounts"];
const PRIVATE_PAGE_FIELDS = ["createdAt", "updatedAt"];
const PAGE_DATA_FUNCTIONS = ["useNuxtData", "useAsyncData"];
const NON_PAGE_SITE_KEYS = ["site:settings", "site:locales"];

type LoadedKind = "media" | "page";

function calleeName(call: AstNode): string | undefined {
  const callee = call.callee;
  return isAstNode(callee) && callee.type === "Identifier" && typeof callee.name === "string" ? callee.name : undefined;
}

function keyPrefix(node: AstNode | undefined): string | undefined {
  if (node === undefined) return undefined;
  const literal = stringValue(node);
  if (literal !== undefined) return literal;
  if (node.type !== "TemplateLiteral" || !Array.isArray(node.quasis)) return undefined;
  const first: unknown = node.quasis[0];
  if (!isAstNode(first)) return undefined;
  const value: unknown = first.value;
  if (typeof value !== "object" || value === null || !("cooked" in value)) return undefined;
  return typeof value.cooked === "string" ? value.cooked : undefined;
}

function isPageDataKey(node: AstNode | undefined): boolean {
  const prefix = keyPrefix(node);
  return prefix !== undefined && prefix.startsWith("site:") && !NON_PAGE_SITE_KEYS.some((key) => prefix.startsWith(key));
}

function loadedKindOf(init: AstNode): LoadedKind | undefined {
  const call = init.type === "AwaitExpression" && isAstNode(init.argument) ? init.argument : init;
  if (call.type !== "CallExpression") return undefined;
  const name = calleeName(call);
  if (name === "useMediaItem") return "media";
  if (name === "useSitePage") return "page";
  if (name !== undefined && PAGE_DATA_FUNCTIONS.includes(name) && isPageDataKey(firstArgument(call))) return "page";
  return undefined;
}

function boundNames(id: AstNode): string[] {
  if (id.type === "Identifier" && typeof id.name === "string") return [id.name];
  if (id.type !== "ObjectPattern") return [];
  const properties = Array.isArray(id.properties) ? id.properties.filter(isAstNode) : [];
  return properties.flatMap((prop) => {
    if (prop.type !== "ObjectProperty" || propertyKeyName(prop) !== "data") return [];
    const value = prop.value;
    return isAstNode(value) && value.type === "Identifier" && typeof value.name === "string" ? [value.name] : [];
  });
}

function namesPageDocument(node: unknown): boolean {
  let found = false;
  if (!isAstNode(node)) return false;
  walk(node, (n) => {
    if (n.type !== "TSTypeReference") return;
    const typeName = n.typeName;
    if (isAstNode(typeName) && typeName.type === "Identifier" && (typeName.name === "PageDocument" || typeName.name === "SiteResponse")) found = true;
  });
  return found;
}

function loadedBindings(root: AstNode): Map<string, LoadedKind> {
  const bindings = new Map<string, LoadedKind>();
  walk(root, (node) => {
    if (node.type === "Identifier" && typeof node.name === "string" && namesPageDocument(node.typeAnnotation)) bindings.set(node.name, "page");
    if (node.type !== "VariableDeclarator") return;
    const init = node.init;
    const id = node.id;
    if (!isAstNode(init) || !isAstNode(id)) return;
    const kind = loadedKindOf(init);
    if (kind === undefined) return;
    for (const name of boundNames(id)) bindings.set(name, kind);
  });
  return bindings;
}

function isMemberAccess(node: AstNode): boolean {
  return node.type === "MemberExpression" || node.type === "OptionalMemberExpression";
}

function chainRootName(node: unknown): string | undefined {
  if (!isAstNode(node)) return undefined;
  if (node.type === "Identifier" && typeof node.name === "string") return node.name;
  if (isMemberAccess(node)) return chainRootName(node.object);
  return undefined;
}

function chainMentionsVariants(node: unknown): boolean {
  if (!isAstNode(node)) return false;
  let found = false;
  walk(node, (n) => {
    if (n.type === "Identifier" && n.name === "variants") found = true;
  });
  return found;
}

function privateFieldOf(kind: LoadedKind, property: string, object: unknown): string | undefined {
  if (kind === "page") return PRIVATE_PAGE_FIELDS.includes(property) ? property : undefined;
  if (property === "state" && chainMentionsVariants(object)) return "variants[].state";
  return PRIVATE_MEDIA_FIELDS.includes(property) ? property : undefined;
}

const LOADED_WORDING: Record<LoadedKind, { what: string; shape: string; suggestion: (field: string) => string }> = {
  media: { what: "a media item", shape: "PublicMediaItem does not carry it", suggestion: (field) => `stop reading "${field}"; it is undefined on the static site and on every anonymous read` },
  page: {
    what: "a page",
    shape: "a public page carries no timestamps, for a signed-in viewer neither",
    suggestion: (field) => `stop reading "${field}"; show a date through a field of your content model instead`,
  },
};

const TEMPLATE_ELEMENT = 1;
const TEMPLATE_INTERPOLATION = 5;
const TEMPLATE_DIRECTIVE = 7;

interface TemplateExpression {
  root: AstNode;
  shadowed: ReadonlySet<string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function expressionSource(exp: unknown): string | undefined {
  return isRecord(exp) && typeof exp.content === "string" && exp.content.trim() !== "" ? exp.content : undefined;
}

function aliasNames(params: string): string[] {
  const names: string[] = [];
  let program: AstNode;
  try {
    program = parseTs(`(${params}) => 0`);
  } catch {
    return names;
  }
  walk(program, (node) => {
    if (node.type !== "ArrowFunctionExpression" || !Array.isArray(node.params)) return;
    for (const param of node.params) {
      if (!isAstNode(param)) continue;
      walk(param, (n) => {
        if (n.type === "Identifier" && typeof n.name === "string") names.push(n.name);
      });
    }
  });
  return names;
}

function scopeAliases(directive: Record<string, unknown>): string[] {
  const source = expressionSource(directive.exp);
  if (source === undefined) return [];
  if (directive.name === "slot") return aliasNames(source);
  if (directive.name !== "for") return [];
  const alias = /^\s*([\s\S]+?)\s+(?:in|of)\s+/.exec(source)?.[1]?.trim();
  return alias === undefined ? [] : aliasNames(alias.replace(/^\(([\s\S]*)\)$/, "$1"));
}

function collectTemplateExpressions(node: unknown, shadowed: ReadonlySet<string>, out: TemplateExpression[]): void {
  if (!isRecord(node)) return;
  const push = (exp: unknown, scope: ReadonlySet<string>): void => {
    const source = expressionSource(exp);
    if (source === undefined) return;
    try {
      out.push({ root: parseTs(`(${source})`), shadowed: scope });
    } catch {
      return;
    }
  };
  if (node.type === TEMPLATE_INTERPOLATION) push(node.content, shadowed);
  let scope = shadowed;
  if (node.type === TEMPLATE_ELEMENT && Array.isArray(node.props)) {
    const directives = node.props.filter((prop): prop is Record<string, unknown> => isRecord(prop) && prop.type === TEMPLATE_DIRECTIVE);
    const aliases = directives.flatMap(scopeAliases);
    if (aliases.length > 0) scope = new Set([...shadowed, ...aliases]);
    for (const directive of directives) if (directive.name === "bind") push(directive.exp, scope);
  }
  if (Array.isArray(node.children)) for (const child of node.children) collectTemplateExpressions(child, scope, out);
}

function templateExpressions(source: string): TemplateExpression[] {
  const out: TemplateExpression[] = [];
  let ast: unknown;
  try {
    ast = parseSfc(source).descriptor.template?.ast;
  } catch {
    return out;
  }
  collectTemplateExpressions(ast, new Set(), out);
  return out;
}

function readsPageDirectly(object: unknown, rootName: string): boolean {
  if (!isAstNode(object)) return false;
  if (object.type === "Identifier") return object.name === rootName;
  if (!isMemberAccess(object) || object.computed === true) return false;
  const property = object.property;
  return isAstNode(property) && property.type === "Identifier" && property.name === "value" && isAstNode(object.object) && object.object.type === "Identifier" && object.object.name === rootName;
}

function filesWithScripts(ctx: SourceRuleContext): Map<string, AstNode[]> {
  const byFile = new Map<string, AstNode[]>();
  for (const { file, root } of consumerScripts(ctx)) byFile.set(file, [...(byFile.get(file) ?? []), root]);
  return byFile;
}

/**
 * A public page and a media item the layer loaded carry only what a visitor without a session receives:
 * reading `folder`, a timestamp, `variantCounts` or a variant's `state` off a `useMediaItem()` result, or a
 * timestamp directly off `useSitePage()`, the page data under a `site:` key or a value typed `PageDocument`, gets
 * `undefined`. A result counts awaited or not. Each `<script>` block is checked with the names it binds itself;
 * the `{{ … }}` and `v-bind` expressions of a `.vue` file's template with the names any of its scripts bind,
 * except where a `v-for` or `v-slot` declares the same name. A value handed on through a prop or a function, and
 * directives such as `v-if`, `v-show` or `v-html`, are not followed. Info only, since the fix is to stop reading
 * the field.
 */
export const privateFieldsRule: SourceRule = {
  id: "site/private-fields",
  needs: "source",
  check(ctx) {
    const findings: Finding[] = [];
    for (const [file, scripts] of filesWithScripts(ctx)) {
      const perScript = scripts.map((root) => ({ root, bindings: loadedBindings(root), shadowed: new Set<string>() }));
      const merged = new Map<string, LoadedKind>();
      for (const { bindings } of perScript) for (const [name, kind] of bindings) merged.set(name, kind);
      if (merged.size === 0) continue;
      const source = file.endsWith(".vue") ? ctx.readFile(file) : undefined;
      const template = source === undefined ? [] : templateExpressions(source).map(({ root, shadowed }) => ({ root, bindings: merged, shadowed }));
      const reported = new Set<string>();
      for (const { root, bindings, shadowed } of [...perScript, ...template]) {
        walk(root, (node) => {
          if (!isMemberAccess(node) || node.computed === true) return;
          const property = node.property;
          if (!isAstNode(property) || property.type !== "Identifier" || typeof property.name !== "string") return;
          const rootName = chainRootName(node.object);
          if (rootName === undefined || shadowed.has(rootName)) return;
          const kind = bindings.get(rootName);
          if (kind === undefined) return;
          if (kind === "page" && !readsPageDirectly(node.object, rootName)) return;
          const field = privateFieldOf(kind, property.name, node.object);
          if (field === undefined || reported.has(`${kind}:${field}`)) return;
          reported.add(`${kind}:${field}`);
          const wording = LOADED_WORDING[kind];
          findings.push({
            id: `site/private-fields:${kind === "page" ? "page." : ""}${field}`,
            rule: "site/private-fields",
            severity: "info",
            tier: "source",
            where: { file, path: field },
            message: `reads "${field}" of ${wording.what} the layer loaded; ${wording.shape}`,
            suggestion: wording.suggestion(field),
            fix: { kind: "none" },
            docs: docsAnchor("site-private-fields"),
          });
        });
      }
    }
    return findings;
  },
};

const DEPLOYMENT_EXTENSIONS = [".sh", ".env", ".yml", ".yaml", ".toml", ".conf", ".service", ".json", ".ts", ".mjs", ".js"];
const DEPLOYMENT_NAMES = /^(Dockerfile|Containerfile|Procfile|\.env(\..+)?)$/;
const LOCKFILES = new Set(["pnpm-lock.yaml", "package-lock.json", "yarn.lock", "package.json"]);
const FORWARDING_ENV = /NUXT_KESTREL_ACCESS_(TRUSTED_HEADER|TRUST_PROXY)\b/;
const FORWARDING_CONFIG = /\b(trustedHeader|trustProxy)\s*:/;
const TRUSTED_PROXIES = /NUXT_KESTREL_ACCESS_TRUSTED_PROXIES|\btrustedProxies\s*:/;

/** Collects the files under `dir` that may configure a deployment: env files, container, service and CI files, and config sources. */
export function deploymentFiles(dir: string, out: string[]): void {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name) && entry.name !== ".git") deploymentFiles(join(dir, entry.name), out);
      continue;
    }
    if (LOCKFILES.has(entry.name)) continue;
    if (DEPLOYMENT_NAMES.test(entry.name) || DEPLOYMENT_EXTENSIONS.some((ext) => entry.name.endsWith(ext))) out.push(join(dir, entry.name));
  }
}

function setsForwarding(file: string, source: string): boolean {
  if (FORWARDING_ENV.test(source)) return true;
  return /(^|[/\\])nuxt\.config\.[cm]?[jt]s$/.test(file) && FORWARDING_CONFIG.test(source);
}

/**
 * 3.0 reads the proxy's forwarding headers only from a peer in `NUXT_KESTREL_ACCESS_TRUSTED_PROXIES`, which
 * defaults to loopback. A project that sets a trusted header or `trustProxy` without that list is named per
 * file, so a proxy that connects from another address is listed before the upgrade goes live.
 */
export const trustedProxiesRule: SourceRule = {
  id: "ops/trusted-proxies",
  needs: "source",
  check(ctx) {
    const files: string[] = [];
    deploymentFiles(ctx.root, files);
    const sources = files.flatMap((file) => {
      const source = ctx.readFile(file);
      return source === undefined ? [] : [{ file, source }];
    });
    if (sources.some(({ source }) => TRUSTED_PROXIES.test(source))) return [];
    return sources.filter(({ file, source }) => setsForwarding(file, source)).map(({ file }): Finding => ({
      id: `ops/trusted-proxies:${relative(ctx.root, file)}`,
      rule: "ops/trusted-proxies",
      severity: "info",
      tier: "source",
      where: { file },
      message: "this file sets a trusted header or trustProxy, but the project sets no NUXT_KESTREL_ACCESS_TRUSTED_PROXIES; forwarding headers now count only from a trusted proxy, which defaults to loopback, so a proxy connecting from any other address is ignored and every request is attributed to it",
      suggestion: "find the address your proxy (and the platform's health check) connects from, and set NUXT_KESTREL_ACCESS_TRUSTED_PROXIES to it unless it is loopback; the server log names every peer whose forwarding headers it ignored",
      fix: { kind: "none" },
      docs: docsAnchor("ops-trusted-proxies"),
    }));
  },
};

/**
 * A block, layout or collection view that renders HTML itself (the places `rawHtmlSinks` finds: `v-html`, a
 * template binding of `innerHTML`, an assignment to `innerHTML`, …) instead of through `<KestrelRichtext>`, including the `Prose.vue`
 * block earlier projects were created with. A warning: the file may sanitize the HTML first, which the tool
 * cannot tell.
 */
export const rawHtmlRule: SourceRule = {
  id: "site/raw-html",
  needs: "source",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of consumerFiles(ctx, RAW_HTML_DIRS)) {
      if (!file.endsWith(".vue")) continue;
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

export const consumerRules: readonly SourceRule[] = [settingsKeyRule, mediaUrlFromIdRule, unstableKeyRule, routeCacheRule, publishAllRule, privateFieldsRule, trustedProxiesRule, rawHtmlRule];
