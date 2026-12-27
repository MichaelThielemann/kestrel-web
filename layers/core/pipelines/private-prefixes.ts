import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { isRecord, parsedConfigOf, valueOf } from './module-config'
import { TRANSFER_MODULE } from './transfer'
import type { ModuleEntry } from './config'

const FILESYSTEM_BLOBSTORE = '@michaelthielemann/kestrel-blobstore-filesystem'
const REPLICATION_MODULE = '@michaelthielemann/kestrel-replication-sqlite'
const BACKUP_MODULE = '@michaelthielemann/kestrel-backup-blobstore'
const MEDIA_MODULE = '@michaelthielemann/kestrel-media-default'
const DELIVERY_STATIC_MODULE = '@michaelthielemann/kestrel-delivery-static'
const IMAGES_MODULE = '@michaelthielemann/kestrel-images-default'
const PUBLIC_SITE_PREFIX = 'site/'
const PUBLIC_PREFIX_SOURCES: readonly { use: string; path: readonly string[] }[] = [
  { use: DELIVERY_STATIC_MODULE, path: ['prefix'] },
  { use: '@michaelthielemann/kestrel-redirects-default', path: ['prefix'] },
  { use: MEDIA_MODULE, path: ['publicCopy', 'prefix'] },
  { use: IMAGES_MODULE, path: ['publicCopy', 'prefix'] },
]
const MEDIA_PREFIX_SOURCES: readonly { use: string; fallback: string }[] = [
  { use: MEDIA_MODULE, fallback: 'media/' },
  { use: IMAGES_MODULE, fallback: 'media-variants/' },
]

type Modules = readonly { use: string; config?: unknown }[]

/** A module whose blobs hold the database or accounts, with the prefix it writes them under. */
export interface PrivatePrefixSource {
  use: string
  /** The config option that sets the prefix. */
  key: string
  prefix: string
  /** What the blobs hold, as a message names it. */
  holds: string
}

function effectiveConfigOf(modules: Modules, use: string): unknown {
  const entry = modules.find((candidate) => candidate.use === use)
  return entry === undefined ? undefined : effectiveModuleConfig(entry)
}

function stringAt(value: unknown, path: readonly string[]): string | undefined {
  let current = value
  for (const key of path) {
    if (!isRecord(current)) return undefined
    current = current[key]
  }
  return typeof current === 'string' ? current : undefined
}

function parsedString(
  modules: Modules,
  use: typeof REPLICATION_MODULE | typeof TRANSFER_MODULE,
  key: string,
): string | undefined {
  const config = parsedConfigOf(modules, use)
  const value = config === undefined ? undefined : valueOf(config, key)
  return typeof value === 'string' ? value : undefined
}

export function privatePrefixSources(modules: Modules): PrivatePrefixSource[] {
  const sources = [
    {
      use: REPLICATION_MODULE,
      key: 'prefix',
      prefix: parsedString(modules, REPLICATION_MODULE, 'prefix'),
      holds: 'the database',
    },
    {
      use: BACKUP_MODULE,
      key: 'key',
      prefix: stringAt(effectiveConfigOf(modules, BACKUP_MODULE), ['key']),
      holds: 'the database',
    },
    {
      use: TRANSFER_MODULE,
      key: 'prefix',
      prefix: parsedString(modules, TRANSFER_MODULE, 'prefix'),
      holds: 'uploaded transfer files and finished exports',
    },
  ]
  return sources.flatMap(({ prefix, ...source }) => (prefix === undefined ? [] : [{ ...source, prefix }]))
}

/** A prefix of files that other users or visitors read, so no private prefix may overlap it. */
export interface SharedPrefix {
  kind: 'public' | 'media'
  prefix: string
  /** The config option that sets the prefix, as a message names it. */
  setting: string
}

function sharedPrefixes(modules: Modules): SharedPrefix[] {
  const setting = (use: string, path: readonly string[]): string => `\`${path.join('.')}\` of ${use}`
  const site: SharedPrefix = {
    kind: 'public',
    prefix: PUBLIC_SITE_PREFIX,
    setting: setting(DELIVERY_STATIC_MODULE, ['prefix']),
  }
  const configured = PUBLIC_PREFIX_SOURCES.flatMap(({ use, path }): SharedPrefix[] => {
    const prefix = stringAt(effectiveConfigOf(modules, use), path)
    return prefix === undefined || prefix === '' ? [] : [{ kind: 'public', prefix, setting: setting(use, path) }]
  })
  const media = MEDIA_PREFIX_SOURCES.flatMap(({ use, fallback }): SharedPrefix[] => {
    if (!modules.some((entry) => entry.use === use)) return []
    return [
      {
        kind: 'media',
        prefix: stringAt(effectiveConfigOf(modules, use), ['prefix']) ?? fallback,
        setting: setting(use, ['prefix']),
      },
    ]
  })
  const publics = configured.some((source) => source.prefix === PUBLIC_SITE_PREFIX) ? configured : [site, ...configured]
  return [...new Map([...publics, ...media].map((source) => [`${source.kind} ${source.prefix}`, source])).values()]
}

/** The public or media prefixes that `prefix` lies in or holds. */
export function overlappedBy(shared: readonly SharedPrefix[], prefix: string): SharedPrefix[] {
  return shared.filter((other) => prefix.startsWith(other.prefix) || other.prefix.startsWith(prefix))
}

/** Every private prefix of `modules` that overlaps a public or media prefix, once for each of those. */
export function prefixOverlaps(modules: Modules): { source: PrivatePrefixSource; other: SharedPrefix }[] {
  const named = modules.some((entry) => entry.use === FILESYSTEM_BLOBSTORE)
    ? namedPrefixes(effectiveConfigOf(modules, FILESYSTEM_BLOBSTORE))
    : []
  const own = named.map((prefix) => ({
    use: FILESYSTEM_BLOBSTORE,
    key: 'privatePrefixes',
    prefix,
    holds: 'files for the owner only',
  }))
  const shared = sharedPrefixes(modules)
  return [...privatePrefixSources(modules), ...own].flatMap((source) =>
    overlappedBy(shared, source.prefix).map((other) => ({ source, other })),
  )
}

function privateSources(modules: Modules): PrivatePrefixSource[] {
  const shared = sharedPrefixes(modules)
  return privatePrefixSources(modules).filter(({ prefix }) => overlappedBy(shared, prefix).length === 0)
}

function namedPrefixes(config: unknown): string[] {
  const named = isRecord(config) ? config.privatePrefixes : undefined
  return Array.isArray(named) ? named.filter((prefix): prefix is string => typeof prefix === 'string') : []
}

/**
 * `modules` with the private prefixes passed to the filesystem blob store, which then creates those files for their
 * owner only; the ones its entry names itself are added, so an empty list removes none. Another blob store gets no
 * such setting.
 */
export function withPrivatePrefixes(modules: ModuleEntry[], from: string): ModuleEntry[] {
  const derived = privateSources(modules).map((source) => source.prefix)
  if (derived.length === 0) return modules
  return modules.map((entry) => {
    if (entry.use !== FILESYSTEM_BLOBSTORE) return entry
    const effective: unknown = effectiveModuleConfig(entry)
    if (!isRecord(effective) || effective.privatePrefixes === undefined)
      return { ...entry, defaults: { from, values: { privatePrefixes: derived } } }
    if (!Array.isArray(effective.privatePrefixes)) return entry
    return {
      ...entry,
      config: {
        ...(isRecord(entry.config) ? entry.config : {}),
        privatePrefixes: [...new Set([...namedPrefixes(effective), ...derived])],
      },
    }
  })
}

/** The private files of `modules` that a filesystem blob store would create readable by other users. */
export function unprotectedPrefixes(modules: Modules): PrivatePrefixSource[] {
  if (!modules.some((entry) => entry.use === FILESYSTEM_BLOBSTORE)) return []
  const named = namedPrefixes(effectiveConfigOf(modules, FILESYSTEM_BLOBSTORE))
  return privateSources(modules).filter((source) => !named.some((prefix) => source.prefix.startsWith(prefix)))
}
