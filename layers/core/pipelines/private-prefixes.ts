import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import { isRecord, parsedConfigOf, valueOf } from "./module-config";
import { TRANSFER_MODULE } from "./transfer";
import type { ModuleEntry } from "./config";

const FILESYSTEM_BLOBSTORE = "@michaelthielemann/kestrel-blobstore-filesystem";
const REPLICATION_MODULE = "@michaelthielemann/kestrel-replication-sqlite";
const BACKUP_MODULE = "@michaelthielemann/kestrel-backup-blobstore";
const MEDIA_MODULE = "@michaelthielemann/kestrel-media-default";
const PUBLIC_SITE_PREFIX = "site/";
const PUBLIC_PREFIX_SOURCES: readonly { use: string; path: readonly string[] }[] = [
  { use: "@michaelthielemann/kestrel-delivery-static", path: ["prefix"] },
  { use: "@michaelthielemann/kestrel-redirects-default", path: ["prefix"] },
  { use: MEDIA_MODULE, path: ["publicCopy", "prefix"] },
  { use: "@michaelthielemann/kestrel-images-default", path: ["publicCopy", "prefix"] },
];

type Modules = readonly { use: string; config?: unknown }[];

/** A module whose blobs hold the database or accounts, with the prefix it writes them under. */
export interface PrivatePrefixSource {
  use: string;
  /** The config option that sets the prefix. */
  key: string;
  prefix: string;
  /** What the blobs hold, as a message names it. */
  holds: string;
}

function effectiveConfigOf(modules: Modules, use: string): unknown {
  const entry = modules.find((candidate) => candidate.use === use);
  return entry === undefined ? undefined : effectiveModuleConfig(entry);
}

function stringAt(value: unknown, path: readonly string[]): string | undefined {
  let current = value;
  for (const key of path) {
    if (!isRecord(current)) return undefined;
    current = current[key];
  }
  return typeof current === "string" ? current : undefined;
}

function parsedString(modules: Modules, use: typeof REPLICATION_MODULE | typeof TRANSFER_MODULE, key: string): string | undefined {
  const config = parsedConfigOf(modules, use);
  const value = config === undefined ? undefined : valueOf(config, key);
  return typeof value === "string" ? value : undefined;
}

export function privatePrefixSources(modules: Modules): PrivatePrefixSource[] {
  const sources = [
    { use: REPLICATION_MODULE, key: "prefix", prefix: parsedString(modules, REPLICATION_MODULE, "prefix"), holds: "the database" },
    { use: BACKUP_MODULE, key: "key", prefix: stringAt(effectiveConfigOf(modules, BACKUP_MODULE), ["key"]), holds: "the database" },
    { use: TRANSFER_MODULE, key: "prefix", prefix: parsedString(modules, TRANSFER_MODULE, "prefix"), holds: "uploaded transfer files and finished exports" },
  ];
  return sources.flatMap(({ prefix, ...source }) => (prefix === undefined ? [] : [{ ...source, prefix }]));
}

function publicPrefixes(modules: Modules): Set<string> {
  const prefixes = new Set([PUBLIC_SITE_PREFIX]);
  for (const source of PUBLIC_PREFIX_SOURCES) {
    const prefix = stringAt(effectiveConfigOf(modules, source.use), source.path);
    if (prefix !== undefined && prefix !== "") prefixes.add(prefix);
  }
  return prefixes;
}

/** The public prefix that `prefix` lies in or holds, if any. */
export function publicPrefixOverlapping(modules: Modules, prefix: string): string | undefined {
  return [...publicPrefixes(modules)].find((pub) => prefix.startsWith(pub) || pub.startsWith(prefix));
}

function privateSources(modules: Modules): PrivatePrefixSource[] {
  const media = stringAt(effectiveConfigOf(modules, MEDIA_MODULE), ["prefix"]);
  return privatePrefixSources(modules).filter(({ prefix }) => publicPrefixOverlapping(modules, prefix) === undefined && media?.startsWith(prefix) !== true);
}

function namedPrefixes(config: unknown): string[] {
  const named = isRecord(config) ? config.privatePrefixes : undefined;
  return Array.isArray(named) ? named.filter((prefix): prefix is string => typeof prefix === "string") : [];
}

/**
 * `modules` with the private prefixes passed to the filesystem blob store, which then creates those files for their
 * owner only; the ones its entry names itself stay. Another blob store gets no such setting.
 */
export function withPrivatePrefixes(modules: ModuleEntry[], from: string): ModuleEntry[] {
  const derived = privateSources(modules).map((source) => source.prefix);
  if (derived.length === 0) return modules;
  return modules.map((entry) => {
    if (entry.use !== FILESYSTEM_BLOBSTORE) return entry;
    const named = namedPrefixes(effectiveModuleConfig(entry));
    if (named.length === 0) return { ...entry, defaults: { from, values: { privatePrefixes: derived } } };
    return { ...entry, config: { ...(isRecord(entry.config) ? entry.config : {}), privatePrefixes: [...new Set([...named, ...derived])] } };
  });
}

/** The private files of `modules` that a filesystem blob store would create readable by other users. */
export function unprotectedPrefixes(modules: Modules): PrivatePrefixSource[] {
  if (!modules.some((entry) => entry.use === FILESYSTEM_BLOBSTORE)) return [];
  const named = namedPrefixes(effectiveConfigOf(modules, FILESYSTEM_BLOBSTORE));
  return privateSources(modules).filter((source) => !named.some((prefix) => source.prefix.startsWith(prefix)));
}
