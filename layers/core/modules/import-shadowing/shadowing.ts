import { isAbsolute, relative, sep } from "node:path";

/** One auto-import as Nuxt hands it to `imports:extend`, or as the preset context lists it. */
export interface ImportEntry {
  name: string;
  as?: string;
  from: string;
  type?: boolean;
  priority?: number;
}

/** Where the entries of a build come from: kestrel-web's layers, the project's own app directories, or anything else. */
export interface ImportRoots {
  layerRoots: readonly string[];
  appRoots: readonly string[];
}

export type ImportSourceKind = "layer" | "app" | "module";

export interface ShadowingFinding {
  name: string;
  layerSources: string[];
  source: string;
  kind: "app" | "module";
}

/**
 * The helpers the consuming guide offers for a project's own calls. A project export of the same name replaces the
 * helper where the project calls it, so only these names are reported.
 */
export const PUBLIC_HELPERS: ReadonlySet<string> = new Set([
  "useApi",
  "useCapabilities",
  "useSitePage",
  "useSiteLocale",
  "useSiteLocaleLinks",
  "useLinkHref",
  "linkHrefOf",
  "mailtoHref",
  "telHref",
  "useSanitizedHtml",
  "useMediaItem",
  "useCollectionData",
  "useSiteSearch",
  "resolveRichtextLinks",
  "stripBrokenPageLinks",
  "formatFieldDate",
  "formatFieldDateRange",
  "formatFieldTime",
  "untranslatedPagesOf",
  "previewBannerOf",
  "defineBlock",
  "textField",
  "richtextField",
  "slugField",
  "numberField",
  "booleanField",
  "datetimeField",
  "dateRangeField",
  "timeField",
  "timeZoneField",
  "choiceField",
  "linkField",
  "mediaField",
  "relationField",
  "jsonField",
  "repeaterField",
]);

function inside(path: string, root: string): boolean {
  return path === root || path.startsWith(root.endsWith(sep) ? root : `${root}${sep}`);
}

/**
 * Sorts an import's source into a kestrel-web layer, an app directory of the project or one of its layers, or a
 * module (a preset package or a directory a module registered). A path that lies in both a layer root and an app
 * root counts as layer; a path inside `node_modules` is never app.
 */
export function classifySource(from: string, roots: ImportRoots): ImportSourceKind {
  if (roots.layerRoots.some((root) => inside(from, root))) return "layer";
  if (!from.includes(`${sep}node_modules${sep}`) && roots.appRoots.some((root) => inside(from, root))) return "app";
  return "module";
}

function nameOf(entry: ImportEntry): string {
  return entry.as ?? entry.name;
}

/**
 * Finds every helper that a kestrel-web layer exports and that another source exports as well, so that the other
 * export replaces the layer's one at the project's own call sites. Only the names in `helpers` are looked at.
 * Type-only entries, doubles inside the layers and sources that rank below the layer's export are not reported.
 * One finding per name and replacing source.
 */
export function findShadowing(imports: readonly ImportEntry[], roots: ImportRoots, helpers: ReadonlySet<string> = PUBLIC_HELPERS): ShadowingFinding[] {
  const layerByName = new Map<string, ImportEntry[]>();
  const others: { entry: ImportEntry; kind: "app" | "module" }[] = [];
  for (const entry of imports) {
    if (entry.type === true) continue;
    const kind = classifySource(entry.from, roots);
    if (kind === "layer") {
      if (!helpers.has(nameOf(entry))) continue;
      const known = layerByName.get(nameOf(entry));
      if (known === undefined) layerByName.set(nameOf(entry), [entry]);
      else known.push(entry);
    } else {
      others.push({ entry, kind });
    }
  }

  const findings = new Map<string, ShadowingFinding>();
  for (const { entry, kind } of others) {
    const name = nameOf(entry);
    const layerEntries = layerByName.get(name);
    if (layerEntries === undefined) continue;
    const winning = layerEntries.filter((layerEntry) => (entry.priority ?? 1) >= (layerEntry.priority ?? 1));
    if (winning.length === 0) continue;
    const key = `${name}\0${entry.from}`;
    if (findings.has(key)) continue;
    findings.set(key, { name, layerSources: [...new Set(winning.map((layerEntry) => layerEntry.from))], source: entry.from, kind });
  }
  return [...findings.values()];
}

/** The key under which a finding is reported once per build process. */
export function findingKey(finding: ShadowingFinding): string {
  return `${finding.name}\0${finding.source}`;
}

function shown(path: string, rootDir: string): string {
  if (!isAbsolute(path)) return path;
  const rel = relative(rootDir, path);
  return rel === "" || rel.startsWith("..") || isAbsolute(rel) ? path : rel.split(sep).join("/");
}

/** The warning text for one finding; paths inside `rootDir` are shown relative to it. */
export function shadowingMessage(finding: ShadowingFinding, rootDir: string): string {
  const layer = finding.layerSources.map((source) => shown(source, rootDir)).join(", ");
  const source = shown(finding.source, rootDir);
  const head = `Auto-import "${finding.name}" from ${source} replaces the kestrel-web helper in ${layer} at your own call sites; the layers keep using their own.`;
  if (finding.kind === "app") return `${head} Rename it in your project to call the helper.`;
  return `${head} The name comes from a module, so renaming a project file does not help.`;
}
