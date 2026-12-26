import { readdirSync, readFileSync, existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";

export type BundledSchemas = { mode: "paths"; schemas: Record<string, string> } | { mode: "inline"; schemas: Record<string, unknown> };

export interface SchemaSources {
  rootDir: string;
  buildDir: string;
  navigationDefault: string;
  redirectsDefault: string;
}

const BODY_SUFFIX = ".body.json";
const PAGES_BODY = "pages.body";

type Lister = (dir: string) => string[];
const listDir: Lister = (dir) => readdirSync(dir);

function consumerBodySchemas(rootDir: string, list: Lister, exists: (path: string) => boolean): Record<string, string> {
  const dir = join(rootDir, "schemas");
  if (!exists(dir)) return {};
  const out: Record<string, string> = {};
  for (const file of list(dir)) {
    if (!file.endsWith(BODY_SUFFIX)) continue;
    out[`${file.slice(0, -BODY_SUFFIX.length)}.body`] = join(dir, file);
  }
  return out;
}

/** The files a project brings as the schema of a body, `schemas/<name>.body.json`; the server puts the protection of the blocks into them when it starts. */
export function ownBodySchemaFiles(rootDir: string): string[] {
  return Object.entries(consumerBodySchemas(rootDir, listDir, existsSync)).flatMap(([target, file]) => (target === PAGES_BODY ? [] : [file]));
}

/** Whether `path` is the place of such a file, whatever is there. */
export function isOwnBodySchemaFile(rootDir: string, path: string): boolean {
  return dirname(path) === join(rootDir, "schemas") && path.endsWith(BODY_SUFFIX) && basename(path) !== `${PAGES_BODY}.json`;
}

export function bundledSchemaPaths(
  sources: SchemaSources,
  exists: (path: string) => boolean = existsSync,
  list: Lister = listDir,
): Record<string, string> {
  const consumerNavigation = join(sources.rootDir, "schemas", "settings.navigation.json");
  const pagesBody = join(sources.buildDir, "kestrel", "pages.body.json");
  return {
    ...consumerBodySchemas(sources.rootDir, list, exists),
    ...(exists(pagesBody) ? { [PAGES_BODY]: pagesBody } : {}),
    "settings.navigation": exists(consumerNavigation) ? consumerNavigation : sources.navigationDefault,
    "redirects.rules": sources.redirectsDefault,
  };
}

export function inlineSchemas(paths: Record<string, string>, read: (path: string) => string = (path) => readFileSync(path, "utf8")): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, path] of Object.entries(paths)) out[key] = JSON.parse(read(path));
  return out;
}

export function renderSchemasModule(bundle: BundledSchemas): string {
  return `export default ${JSON.stringify(bundle)};\n`;
}
