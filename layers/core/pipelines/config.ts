import { resolve } from 'node:path'
import { effectiveModuleConfig, localStartRequested } from '@michaelthielemann/kestrel'
import { mediaTypeAllowed } from '@michaelthielemann/kestrel-contracts/helpers/mediaType'
import { normalizeSiteUrl } from '@michaelthielemann/kestrel-delivery-static/site-url'
import {
  MEDIA_PUBLIC_PATH,
  MOUNT_PATH,
  MOUNTS_FIELD,
  RESERVED_PAGE_SEGMENTS,
  envBuildAssetsPath,
  servedPathPrefixes,
} from '../mount-path'
import { resolveWorkflow } from '../collections-ui/workflow'
import type { WorkflowUi } from '../collections-ui/workflow'
import { BLOCK_ALIASES_FIELD, BODY_FIELD } from '../collections-ui/serialize'
import {
  deviceKeys,
  envRecovery,
  envRobots,
  envStorageMigrations,
  mfaKey,
  type EnvMap,
  type Recovery,
  type SigningKeys,
} from '../config'
import { resolveStorageTypes } from '../field-types'
import { collectHostWarning } from '../config/host-warnings'
import type { FieldTypes } from '../field-types'
import { isGenericCollection } from './collections'
import { mediaAcceptOverrideFindings } from './media-accept-overrides'
import { layerBucket } from './ratelimit-buckets'
import { MEDIA_REPLACE_KEY } from './media-replace'
import { MEDIA_TRASH_RETENTION_KEY } from './media-trash'
import { anonymousFieldGrants, withConsumerGrants } from './field-grants'
import { presetAuthzPipelines } from './authz-pipelines'
import { migrationLiveWhen } from './migration-live-when'
import { mountedCollections, parentFieldOf, routedCollections } from './paths'
import type { PipelineChanges } from './field-grants'
import type { CollectionModel } from './collections'
import { INDEX_EXPORT_DELAYS } from './index-delays'
import { delaysFor, lanesFor, presetSchemas, referenceAccept, referenceSchemas, relayPipelinesFor } from './index'
import { DEFAULT_LIMIT_INPUT_PIXELS } from '@michaelthielemann/kestrel-images-default/impl'
import { DATA_FILE_PATH, SEARCH_INDEX_PATH } from './delivery-names'
import { deliveryDataConfig, refuseSearchWhileOff, searchCollectionsConfig } from './collection-data'
import type { CollectionData } from '../collection-data/index'
import type { Localized } from '../app/types/kestrel'
import { hiddenBlockFields } from './hidden-blocks'
import { REFERENCES_MODULE, schemasOf } from './reference-schemas'
import {
  presetTransferConfig,
  TRANSFER_DEFAULT_MAX_ATTEMPTS,
  TRANSFER_MODULE,
  transferQueueConfig,
  withTransferRights,
} from './transfer'
import { withPrivatePrefixes } from './private-prefixes'
import { INBOX_MODULE, inboxTypes } from './features/inbox'
import { BULK_DEFAULT_MAX_ATTEMPTS, BULK_MODULE, bulkQueueConfig, presetBulkConfig } from './bulk'
import { MFA_MODULE } from './features/mfa'
import type { Feature } from './index'
import {
  resolveWorkflowDefinitions,
  unlockedLiveStates,
  WORKFLOW_MODULE,
  workflowCollections,
  workflowLiveValues,
} from './workflow'
import type { WorkflowDefinitions, WorkflowEntry } from './workflow'

export interface ModuleEntry {
  use: string
  config?: unknown
  /** Values `presetModuleConfig` computed for this module, reported by `describeConfig` as `status: "default"` with `source: "preset"` until `config` overrides a path. */
  defaults?: { from: string; values: Record<string, unknown> }
}

export interface PresetContentModel {
  locales?: string[]
  defaultLocale?: string
  types: Record<string, CollectionModel>
  /** Per type, the new field to the old field it replaces; the last step of retiring a field over two releases, checked by `content/default` at start. */
  renames?: Record<string, Record<string, string>>
  /** Per type, the fields whose stored values are given up, or `true` for a type that is no longer declared. */
  dropped?: Record<string, string[] | true>
  /** Locales whose stored translations are given up. */
  droppedLocales?: string[]
}

export interface PresetRoles {
  roles: Record<string, string[]>
  anonymous: string[]
  /**
   * Fields a caller without a session keeps, per resource, on top of the grants the preset derives from the
   * content model and the features: a resource named here replaces the derived grant, an empty list removes it.
   */
  anonymousFields?: Record<string, string[]>
  /** Per role, the fields a caller holding it keeps of a resource; a role without a grant for a resource keeps everything. */
  fields?: Record<string, Record<string, string[]>>
}

export interface PresetBootstrap {
  username: string
  passwordHash: string
  roles?: string[]
}

export interface PresetMediaPolicy {
  maxBytes?: number
  allowedTypes?: string[]
  deniedTypes?: string[]
  /** Days a deleted media item stays in the trash before the nightly run removes it for good; default 30. `0` turns the trash off: no trash pipelines are composed, and the admin deletes for good after a confirmation dialog. Restore or empty the trash before setting `0`: items left in it cannot be listed, restored or purged while the trash is off. */
  trashRetentionDays?: number
  /** Lets an editor replace a media file by a new version of the same type under the same URL: media-default's `replaceOriginals`, which also makes `/media/` originals revalidate (`no-cache` and an `ETag`) instead of `immutable`; default `false`. Turn it on only where every host that serves `/media/` revalidates originals, as the nginx template in the deployment docs does. */
  replaceOriginals?: boolean
}

export interface PresetMfa {
  /** The key that seals every second factor's secret: 32 bytes as 64 hex digits or 43 base64url characters, kept outside the database; default `mfaKey()`, which reads `KESTREL_MFA_KEY`. */
  secretKey?: string
  /** Keys `secretKey` replaced: factors sealed under one of them keep working and move to `secretKey` at their next sign-in. */
  previousSecretKeys?: string[]
  /** The name an authenticator app shows next to the account; the site title is a good choice. */
  issuer?: string
  /** Who must set up a second factor before signing in; default every account. */
  enforce?: 'all' | 'none' | { permissions: string[] }
}

export interface PresetRateLimit {
  /** Sign-in requests per client address (an IPv6 address by its /64), successful ones and each second-factor step included; default 20 per 60 seconds. */
  login?: { limit: number; windowSeconds: number }
  /** Sign-in attempts per account, from any address; `maxBlockSeconds` bounds the growing block. */
  loginAccount?: { limit: number; windowSeconds: number; maxBlockSeconds?: number }
  /** Password checks of a signed-in user: changing the password and confirming it again. */
  passwordCheck?: { limit: number; windowSeconds: number; maxBlockSeconds?: number }
  /** Sign-in attempts from each device the account signed in from before, counted in place of `loginAccount`, so a block of the account does not stop its owner's devices. */
  knownDevice?: { limit: number; windowSeconds: number; maxBlockSeconds?: number }
  /** How the cookies of known devices are signed: `secretKey` (32 bytes as 64 hex digits or 43 base64url characters; default `deviceKeys()`: `KESTREL_DEVICE_KEY`, else the `mfa` feature's keys), `previousSecretKeys` it replaced, whose cookies stay valid until they expire, and `maxAgeSeconds` (default 30 days). */
  deviceCookies?: { secretKey?: string; previousSecretKeys?: string[]; maxAgeSeconds?: number }
}

/** The names and limits of the search index files the `search` option writes; delivery-static's defaults apply to a limit that is left out. */
export interface PresetSearch {
  /**
   * The name visitors read for the hits of a collection with pages, by collection: one text for every language, or one per
   * language. The plural in `collectionsUi` stands for a name or language left out. A collection without pages is named in `search.label` of
   * `shared/data.ts`.
   */
  labels?: Readonly<Record<string, Localized>>
  /** Characters of a page's text the file keeps, cut at a word end; `null` (default) keeps all of it, `0` none. */
  maxTextChars?: number | null
  /** A written file above this many bytes logs a warning; 4 MiB by default. */
  warnBytes?: number
}

export interface PresetLlms {
  full?: boolean
  headings?: Record<string, string>
}

/** What delivery-static writes to `robots.txt`; `false` leaves robots.txt to the site. */
export type PresetRobots =
  | {
      /** `"allow"` lets crawlers in, `"disallow"` keeps them out; without it, the policy `KESTREL_ROBOTS_POLICY` names, and with that unset too `allow` in a production build (`nuxt build` fixes `NODE_ENV` to `production` inside the server bundle, whatever the running process sets) and `disallow` under `nuxt dev`, with a warning at boot. */
      policy?: 'allow' | 'disallow'
      /** Lines appended verbatim after the policy, such as `Disallow: /preview/`. */
      extra?: string[]
    }
  | false

/** The settings of the `inbox` feature in {@link presetModuleConfig}. */
export interface PresetInbox {
  /** How many days a message is kept, read or not. Default `30`. */
  retentionDays?: number
  /** How many messages one user holds; a new one beyond it pushes out the user's oldest. Default `100`. */
  maxPerUser?: number
}

/** The settings of the `transfer` feature in {@link presetModuleConfig}. */
export interface PresetTransfer {
  /** Per collection, the `json` fields that hold a block tree; an export or an import check with `omitHiddenBlocks` leaves their hidden blocks out. Default: `hiddenBlockFields()` of the collections, the fields every public read leaves hidden blocks out of. */
  blockFields?: Readonly<Record<string, readonly string[]>>
}

export interface PresetEventsQueue {
  pollMs?: number
  batch?: number
  maxAttempts?: number
  backoffSeconds?: number[]
  lockTtlSeconds?: number
  retentionDays?: number
  relayMs?: number
  /**
   * Answers a save before its page is rendered: `publishPage` runs in a lane of its own (`publish`) instead of in the
   * request, and the save response reports `_events.status: "pending"` until the lane has run. `unpublishPage` stays
   * in the request, so a deleted page is not served after the response. Needs the `eventsQueue` and `delivery`
   * features; not passed to the module. Default `false`.
   */
  publishInLane?: boolean
}

export interface PresetRevisions {
  /**
   * Keeps what an editor saves on a live page apart from the page, as a working copy a person with the right to
   * publish applies later. `true` covers every multi collection with a status workflow, a list of names only those.
   * Off by default; pipelines, routes and the editor's copy mode exist only for the collections listed.
   */
  workingCopy?: boolean | readonly string[]
  keep?: number
  maxSnapshotBytes?: number
  pruneOnWrite?: boolean
  maxLimit?: number
}

export interface PresetTrash {
  /** Days a deleted document, or a removed translation, stays in the trash before the nightly run removes it for good, revision history included; default 30. */
  retentionDays?: number
  /**
   * Whether an entry in the trash records who deleted it, as the user's id and name, until the entry is purged or the
   * user is deleted; default `false`. Leave it off where the staff's representatives have not agreed to the trash
   * naming the person who deleted a page: the trash then shows no deleter at all. Turning it on changes what the
   * trash stores about people, so it belongs in the same review as the other records of who did what (audit log, revision authors).
   */
  recordActor?: boolean
}

export interface PresetAudit {
  retentionDays?: number
  /**
   * Whether a failed sign-in keeps the username it tried as `params.username` of the `auth.failed` entry. The name helps
   * trace password spraying, but can be a password typed into the wrong field, which then stays in the database, the
   * replica and the backups until `retentionDays` has passed. Default `true`; `false` keeps pipeline, step, code,
   * address and time without the name.
   */
  recordAttemptedUsername?: boolean
}

export interface PresetReplication {
  /**
   * Names the site the replica belongs to, passed to `kestrel-replication-sqlite` as `siteId`: a start whose replica
   * names another site refuses to run, and a replica without a name takes this one at the first start. Give each
   * environment its own value; `envReplication()` reads it from `KESTREL_REPLICA_SITE_ID`. Needs the `replication`
   * feature. Without it `definePreset()` refuses the start with `preset/replica-site-id-unset`, except in a local start
   * (`KESTREL_LOCAL_START`, which `kestrel update` sets for its start on a copy of the data), which takes the stand-in
   * `local-start`.
   */
  siteId?: string
}

export interface PresetMigrations {
  migrations: unknown[]
  mode?: string
}

export interface PresetPaths {
  /**
   * The most paths (documents × locales) one save may move, `site-default`'s `maxCascade`. A save above it is
   * rejected; while a save below it runs, every other request waits.
   */
  maxCascade?: number
}

export interface PresetSession {
  identifier?: 'username' | 'email'
  minPasswordLength?: number
  sessionTtlSeconds?: number
  /**
   * End a session after this many seconds without a request (at least 120), on top of `sessionTtlSeconds`; unset,
   * there is no idle limit. Setting it also routes `GET /me/session`, which the admin follows to warn before the
   * limit ends a session.
   */
  idleTimeoutSeconds?: number
  /** Mark the session cookie `Secure` (default); `false` only to sign in over plain HTTP from another host during development. */
  secureCookie?: boolean
}

/** The settings of the `presence` feature. */
export interface PresetPresence {
  /**
   * Show in the page list, the tree, collection lists and the overview who is editing an entry. Off by default: the
   * names then show only in the editor of a record, to people who have it open themselves. On, everyone who may write
   * a collection sees who is editing its entries without opening them and without being named there.
   */
  inLists?: boolean
}

export interface PresetModuleConfigOptions {
  dataDir: string
  blobstore: ModuleEntry
  model: PresetContentModel
  features: readonly Feature[]
  roles: PresetRoles
  bootstrap: PresetBootstrap
  /**
   * Emergency access after a lockout, given to authn-multi and, with the `mfa` feature, to mfa-totp: at the next start
   * the existing account named `username` gets `passwordHash` as its password, its sessions end and its second factor
   * is removed, once per value. Default `envRecovery()`, which reads `KESTREL_RECOVERY_USERNAME` and
   * `KESTREL_RECOVERY_PASSWORD_HASH`; `null` turns it off whatever the environment says.
   */
  recovery?: Recovery | null
  collectionsUi?: Record<
    string,
    WorkflowUi & {
      editor?: 'fields' | 'blocks'
      hiddenBlocks?: boolean
      fieldOverrides?: Record<string, { type?: string }>
    }
  >
  fieldTypes?: FieldTypes
  media?: PresetMediaPolicy
  ratelimit?: PresetRateLimit
  llms?: PresetLlms
  /**
   * The site search: delivery-static writes `_search/<locale>.json` with the text of every delivered page, which
   * `useSiteSearch()` reads. Off by default; needs the `delivery` feature.
   */
  search?: boolean | PresetSearch
  /**
   * The collections published as JSON files under `/_data/`, as `shared/data.ts` declares them with
   * `defineCollectionData()`; `useCollectionData()` reads them. Needs the `delivery` feature. Pass the same value to
   * `definePreset()`, which checks what the files make public.
   */
  data?: CollectionData
  /**
   * Public path prefixes whose pages sitemap.xml, llms.txt, llms-full.txt, the search index and the data files leave out, such as
   * `"/intern"`: every folder that only the web server protects belongs here.
   */
  unlistedPaths?: string[]
  /** Whether delivery-static writes sitemap.xml; default `true`. */
  sitemap?: boolean
  /**
   * What delivery-static does with the files of an address a redirect covers: `"keep"` (default) leaves the last
   * rendered state at the address, `"remove"` takes it away, for a host that answers redirect rules at once.
   */
  redirectedFiles?: 'keep' | 'remove'
  robots?: PresetRobots
  migrations?: PresetMigrations
  /** The second-factor settings of the `mfa` feature. */
  mfa?: PresetMfa
  revisions?: PresetRevisions
  /** The settings of the `trash` feature. */
  trash?: PresetTrash
  audit?: PresetAudit
  replication?: PresetReplication
  session?: PresetSession
  eventsQueue?: PresetEventsQueue
  /** The settings of the `transfer` feature. */
  transfer?: PresetTransfer
  /** The settings of the `inbox` feature. */
  inbox?: PresetInbox
  /** The settings of the `presence` feature. */
  presence?: PresetPresence
  /**
   * The workflow of each collection for the `workflow` feature, as a template name (`"default"`, `"review"`) or a
   * definition; `false` leaves a collection out. Every other multi collection with a status workflow gets `"default"`.
   * Needs the `workflow` feature.
   */
  workflow?: Record<string, WorkflowEntry>
  /** The slug served at a locale's root; the same value `definePreset()` takes as `homeSlug`. Default `"home"`. */
  homeSlug?: string
  /** Whether the default locale's public paths carry its prefix too, as `shared/model` declares it. Default `false`. */
  prefixPrimary?: boolean
  paths?: PresetPaths
  /**
   * The URL path the Nuxt build assets are served under, `app.baseURL` joined with `app.buildAssetsDir`
   * (`/assets` for `buildAssetsDir: "/assets/"`, `/site/assets` with `baseURL: "/site/"`). No redirect source may
   * lie under it. Default: the path `NUXT_APP_BASE_URL` and `NUXT_APP_BUILD_ASSETS_DIR` name when the server starts, `/_nuxt` without
   * them. A site that moves the build assets at build time sets this option or the same variables at start too.
   */
  buildAssetsPath?: string
  overrides?: Partial<Record<string, Record<string, unknown>>>
  /**
   * The `exclude`, `overrides` and `unlimitedLogin` given to `definePreset()`, the same object: a resource whose every
   * preset read they exclude or override without its `authz.fields` step gets no derived anonymous field grant, and
   * `unlimitedLogin` names the sign-in pipelines in `unlimitedPublicWrites` of `authz-roles`.
   */
  pipelines?: PipelineChanges
}

type ReferenceTarget = { content: string } | { media: true }

const MEDIA_PREFIX = 'media/'
const SITE_PREFIX = 'site/'
/** The name of the SQLite database file `presetModuleConfig()` opens in its `dataDir`. */
export const PRESET_DATABASE_FILE = 'kestrel.db'

/** The SQLite database file `presetModuleConfig()` opens: `KESTREL_DATABASE_FILE` in `env` resolved against `base` when it is set, else {@link PRESET_DATABASE_FILE} in `dataDir`. */
export function presetDatabaseFile(dataDir: string, env: EnvMap = process.env, base: string = process.cwd()): string {
  const file = env.KESTREL_DATABASE_FILE
  return file === undefined || file === '' ? resolve(dataDir, PRESET_DATABASE_FILE) : resolve(base, file)
}
/** The `dependencies.maxAgeSeconds` of `kestrel-delivery-static` `presetModuleConfig()` sets: a live page is re-rendered in the background when it was last published longer ago. */
export const DELIVERY_MAX_AGE_SECONDS = 86400
/** The `maxAttempts` of `kestrel-events-queue` when its config names none; delivery-static retries a failed re-render as often. */
export const QUEUE_DEFAULT_MAX_ATTEMPTS = 5
/** The `backoffSeconds` of `kestrel-events-queue` when its config names none; delivery-static waits as long between re-render attempts. */
export const QUEUE_DEFAULT_BACKOFF_SECONDS: readonly number[] = [5, 30, 120, 600]
const MEDIA_REFERENCE_TARGET = 'media'
const PAGES_COLLECTION = 'pages'
const PRESET_SOURCE = 'preset'

const DEFAULT_MEDIA_MAX_BYTES = 5 * 1024 * 1024
const DEFAULT_MEDIA_TRASH_RETENTION_DAYS = 30
const DEFAULT_TRASH_RETENTION_DAYS = 30
const DEFAULT_MEDIA_ALLOWED_TYPES = ['image/*', 'application/pdf']
const DEFAULT_MEDIA_DENIED_TYPES = ['text/html', 'application/xhtml+xml']
const SVG_CONTENT_TYPE = 'image/svg+xml'
const MEDIA_MODULE = '@michaelthielemann/kestrel-media-default'
const IMAGES_MODULE = '@michaelthielemann/kestrel-images-default'
const SANITIZE_SVG_MODULE = '@michaelthielemann/kestrel-sanitize-svg'
const DEFAULT_LLMS_HEADINGS = { [PAGES_COLLECTION]: 'Pages' }
const DEFAULT_SESSION: Required<Omit<PresetSession, 'idleTimeoutSeconds'>> = {
  identifier: 'username',
  minPasswordLength: 12,
  sessionTtlSeconds: 86400,
  secureCookie: true,
}
const REPORT_VERB = 'manage'
const DEFAULT_LINKS = { timeoutMs: 10000, concurrency: 4, recheckAfterSeconds: 21600, reportVerb: REPORT_VERB }

const MEDIA_LIST_GRANTS = new Set(['*', 'media.*', 'media.list'])

/** Every role that may read media also lists the library: `media.list` joins a role that grants `media.read` without it. */
export function withMediaListing(roles: Record<string, string[]>): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(roles).map(([role, grants]) => [
      role,
      grants.includes('media.read') && !grants.some((grant) => MEDIA_LIST_GRANTS.has(grant))
        ? [...grants, 'media.list']
        : grants,
    ]),
  )
}

function requireOption<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new Error(`presetModuleConfig: option "${name}" is required`)
  return value
}

function presenceInLists(presence: unknown, enabled: boolean): boolean {
  if (presence === undefined) return false
  if (!isPlainRecord(presence))
    throw new Error('presetModuleConfig: presence must be an object such as { inLists: true }')
  const unknown = Object.keys(presence).find((key) => key !== 'inLists')
  if (unknown !== undefined)
    throw new Error(`presetModuleConfig: presence has no option "${unknown}"; the one it takes is inLists`)
  const inLists: unknown = presence.inLists
  if (inLists !== undefined && typeof inLists !== 'boolean')
    throw new Error('presetModuleConfig: presence.inLists must be true or false')
  if (inLists === true && !enabled)
    throw new Error(
      'presetModuleConfig: presence.inLists needs the feature "presence", which is off; add "presence" to features, or remove presence.inLists',
    )
  return inLists === true
}

function imagePixelLimit(overrides: PresetModuleConfigOptions['overrides']): number {
  const limit = overrides?.[IMAGES_MODULE]?.limitInputPixels
  return typeof limit === 'number' && Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_LIMIT_INPUT_PIXELS
}

function trashRetention(media: PresetMediaPolicy | undefined): Record<string, number> {
  const days = media?.trashRetentionDays ?? DEFAULT_MEDIA_TRASH_RETENTION_DAYS
  if (!Number.isInteger(days) || days < 0)
    throw new Error(
      'presetModuleConfig: media.trashRetentionDays must be a whole number of days, 0 to turn the trash off',
    )
  return days === 0 ? {} : { [MEDIA_TRASH_RETENTION_KEY]: days }
}

function collectionTrashRetention(trash: PresetTrash | undefined): number {
  const days = trash?.retentionDays ?? DEFAULT_TRASH_RETENTION_DAYS
  if (!Number.isInteger(days) || days < 1)
    throw new Error('presetModuleConfig: trash.retentionDays must be a whole number of days, at least 1')
  return days
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function splitOwn(
  values: Record<string, unknown>,
  own: Record<string, unknown>,
): { derived: Record<string, unknown>; own: Record<string, unknown> } {
  const derived: Record<string, unknown> = {}
  const mine: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(values)) {
    const mark = own[key]
    if (mark === undefined) {
      derived[key] = value
    } else if (isPlainRecord(mark) && isPlainRecord(value)) {
      const inner = splitOwn(value, mark)
      if (Object.keys(inner.own).length === 0 || Object.keys(inner.derived).length > 0) derived[key] = inner.derived
      if (Object.keys(inner.own).length > 0) mine[key] = inner.own
    } else {
      mine[key] = value
    }
  }
  return { derived, own: mine }
}

function preset(use: string, values: Record<string, unknown>, own: Record<string, unknown> = {}): ModuleEntry {
  const layers = splitOwn(values, own)
  return {
    use,
    defaults: { from: PRESET_SOURCE, values: layers.derived },
    ...(Object.keys(layers.own).length === 0 ? {} : { config: layers.own }),
  }
}

function typePatterns(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((pattern): pattern is string => typeof pattern === 'string') : undefined
}

function assertSvgSanitized(modules: readonly ModuleEntry[]): void {
  const mediaEntry = modules.find((entry) => entry.use === MEDIA_MODULE)
  const media = mediaEntry === undefined ? undefined : effectiveModuleConfig(mediaEntry)
  if (
    typeof media !== 'object' ||
    media === null ||
    !('publicCopy' in media) ||
    media.publicCopy === undefined ||
    media.publicCopy === null
  )
    return
  if (modules.some((entry) => entry.use === SANITIZE_SVG_MODULE)) return
  const allowed =
    ('allowedTypes' in media ? typePatterns(media.allowedTypes) : undefined) ?? DEFAULT_MEDIA_ALLOWED_TYPES
  const denied = ('deniedTypes' in media ? typePatterns(media.deniedTypes) : undefined) ?? []
  if (!mediaTypeAllowed(allowed, denied, SVG_CONTENT_TYPE)) return
  throw new Error(
    `presetModuleConfig: media-default has publicCopy set (the "delivery" feature sets it) and its allowedTypes allow "${SVG_CONTENT_TYPE}", but the "sanitizeSvg" feature is not enabled` +
      ` – either add "sanitizeSvg" to features (it inserts sanitize.svg before media.upload) or deny "${SVG_CONTENT_TYPE}" in media.deniedTypes`,
  )
}

function refTargetOf(field: unknown): string | undefined {
  if (typeof field !== 'object' || field === null) return undefined
  if (!('type' in field) || field.type !== 'ref') return undefined
  if (!('to' in field) || typeof field.to !== 'string' || field.to.length === 0) return undefined
  return field.to
}

function referenceTargets(types: Record<string, CollectionModel>): Record<string, ReferenceTarget> {
  const targets: Record<string, ReferenceTarget> = { [MEDIA_REFERENCE_TARGET]: { media: true } }
  for (const [name, model] of Object.entries(types)) {
    if (model.kind === 'multi') targets[name] = { content: name }
  }
  for (const model of Object.values(types)) {
    for (const field of Object.values(model.fields)) {
      const to = refTargetOf(field)
      if (to !== undefined && to !== MEDIA_REFERENCE_TARGET && to in types) targets[to] = { content: to }
    }
  }
  return targets
}

function withDerivedBlockAliases(
  types: Record<string, CollectionModel>,
  collectionsUi: Record<string, { editor?: 'fields' | 'blocks' }> | undefined,
): Record<string, CollectionModel> {
  const result: Record<string, CollectionModel> = {}
  for (const [name, model] of Object.entries(types)) {
    const derives =
      collectionsUi?.[name]?.editor === 'blocks' && BODY_FIELD in model.fields && !(BLOCK_ALIASES_FIELD in model.fields)
    result[name] = derives ? { ...model, fields: { ...model.fields, [BLOCK_ALIASES_FIELD]: { type: 'json' } } } : model
  }
  return result
}

const VALIDATE_JSONSCHEMA_MODULE = '@michaelthielemann/kestrel-validate-jsonschema'

function referencesConfig(
  types: Record<string, CollectionModel>,
  indexed: Record<string, string | Record<string, unknown>>,
  accept: Record<string, string[]>,
): Record<string, unknown> {
  return {
    targets: referenceTargets(types),
    reportVerb: REPORT_VERB,
    ...(Object.keys(indexed).length === 0 ? {} : { schemas: indexed, watch: process.env.NODE_ENV !== 'production' }),
    ...(Object.keys(accept).length === 0 ? {} : { accept }),
  }
}

function deliveryTypes(
  types: Record<string, CollectionModel>,
  blockFields: Readonly<Record<string, string[]>>,
  live: Record<string, { field: string; live: string }>,
): Record<string, { omitHiddenBlocks?: string[]; statusField?: string; publishedValue?: string }> {
  return Object.fromEntries(
    routedCollections(types).map((name) => {
      const fields = blockFields[name]
      const state = live[name]
      return [
        name,
        {
          ...(fields === undefined ? {} : { omitHiddenBlocks: [...fields] }),
          ...(state === undefined ? {} : { statusField: state.field, publishedValue: state.live }),
        },
      ]
    }),
  )
}

function declaredLiveValues(
  types: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi> | undefined,
): Record<string, { field: string; live: string }> {
  return Object.fromEntries(
    routedCollections(types).flatMap((name) => {
      const model = types[name]
      const workflow = model === undefined ? undefined : resolveWorkflow(name, model, collectionsUi?.[name])
      if (workflow === undefined || (workflow.field === 'status' && workflow.live === 'published')) return []
      return [[name, { field: workflow.field, live: workflow.live }]]
    }),
  )
}

function pluralLabel(name: string, ui: WorkflowUi | undefined): string {
  const label: unknown = typeof ui === 'object' && ui !== null && 'label' in ui ? Reflect.get(ui, 'label') : undefined
  const plural: unknown = typeof label === 'object' && label !== null ? Reflect.get(label, 'plural') : undefined
  if (typeof plural === 'string') return plural
  const en: unknown = typeof plural === 'object' && plural !== null ? Reflect.get(plural, 'en') : undefined
  return typeof en === 'string' ? en : name.charAt(0).toUpperCase() + name.slice(1)
}

function llmsHeadings(
  types: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi> | undefined,
): Record<string, string> {
  return {
    ...DEFAULT_LLMS_HEADINGS,
    ...Object.fromEntries(mountedCollections(types).map((name) => [name, pluralLabel(name, collectionsUi?.[name])])),
  }
}

function localizedField(model: CollectionModel, field: string): boolean {
  const definition = model.fields[field]
  return typeof definition === 'object' && definition !== null && Reflect.get(definition, 'localized') === true
}

function contentTypesOf(
  types: Record<string, CollectionModel>,
  definitions: WorkflowDefinitions | undefined,
): Record<string, CollectionModel> {
  const stored = Object.fromEntries(
    Object.entries(types).map(([name, { mount: _mount, indexes: _indexes, ...model }]) => {
      const definition = definitions?.[name]
      const live =
        definition === undefined ? undefined : Object.entries(definition.states).find(([, state]) => state.live)?.[0]
      return [
        name,
        definition !== undefined && live !== undefined && localizedField(model, definition.field)
          ? { ...model, completeWhen: { field: definition.field, equals: live } }
          : model,
      ]
    }),
  )
  if (mountedCollections(types).length === 0) return stored
  const settings = stored.settings
  if (settings === undefined || settings.kind !== 'single')
    throw new Error(
      `presetModuleConfig: collection "${mountedCollections(types)[0] ?? ''}" is mounted, which needs a single "settings" collection to store the mount pages`,
    )
  if (MOUNTS_FIELD in settings.fields)
    throw new Error(
      `presetModuleConfig: "settings.${MOUNTS_FIELD}" is reserved for the mount pages of mounted collections`,
    )
  return {
    ...stored,
    settings: { ...settings, fields: { ...settings.fields, [MOUNTS_FIELD]: { type: 'json', required: true } } },
  }
}

function isIndexList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.length > 0 && value.every((field) => typeof field === 'string' && field !== '')
}

function contentIndexes(types: Record<string, CollectionModel>): { indexes: Record<string, string[][]> } | undefined {
  const indexes: Record<string, string[][]> = {}
  for (const [name, model] of Object.entries(types)) {
    if (model.indexes === undefined) continue
    if (!Array.isArray(model.indexes) || !model.indexes.every(isIndexList)) {
      throw new Error(
        `presetModuleConfig: collection "${name}" has indexes that are not lists of field names – declare each index as a non-empty list such as ["status", "updatedAt"]`,
      )
    }
    indexes[name] = model.indexes.map((fields) => [...fields])
  }
  return Object.keys(indexes).length === 0 ? undefined : { indexes }
}

interface LiveStates {
  statusField: string
  liveStatuses: string[]
}

function liveStatesOf(
  types: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi> | undefined,
  override: Record<string, unknown> | undefined,
): LiveStates | undefined {
  const fields = new Set<string>()
  const live = new Set<string>()
  for (const [name, model] of Object.entries(types)) {
    if (!isGenericCollection(name) || model.kind !== 'multi') continue
    const workflow = resolveWorkflow(name, model, collectionsUi?.[name])
    if (workflow === undefined) continue
    fields.add(workflow.field)
    live.add(workflow.live)
  }
  if (fields.size === 0) return undefined
  if (fields.size > 1) {
    const missing = ['statusField', 'liveStatuses'].filter((key) => override?.[key] === undefined)
    if (missing.length === 0) return undefined
    throw new Error(
      `presetModuleConfig: feature "revisions" needs one status field across the collections, found ${[...fields].map((field) => `"${field}"`).join(', ')}` +
        ' – set "statusField" and "liveStatuses" via overrides["@michaelthielemann/kestrel-revisions-default"]' +
        (missing.length === 1 ? `; "${missing[0] ?? ''}" is missing there` : ''),
    )
  }
  return { statusField: [...fields][0] ?? '', liveStatuses: [...live].sort() }
}

function workingCopiesOption(
  option: boolean | readonly string[] | undefined,
  types: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi> | undefined,
): string[] {
  if (option === undefined || option === false) return []
  if (option === true) {
    return Object.entries(types)
      .filter(
        ([name, model]) =>
          isGenericCollection(name) &&
          model.kind === 'multi' &&
          resolveWorkflow(name, model, collectionsUi?.[name]) !== undefined,
      )
      .map(([name]) => name)
  }
  for (const name of option) {
    const model = types[name]
    if (model === undefined || model.kind !== 'multi' || !isGenericCollection(name)) {
      throw new Error(
        `presetModuleConfig: revisions.workingCopy names "${name}", which is not a multi collection of the model`,
      )
    }
  }
  return [...option]
}

const RESERVED_PATHS = [MOUNT_PATH, '/admin', MEDIA_PUBLIC_PATH]
const DEFAULT_HOME_SLUG = 'home'

function liveWhenOf(name: string, model: CollectionModel, ui: WorkflowUi | undefined): Record<string, string> {
  const workflow = resolveWorkflow(name, model, ui)
  return workflow === undefined ? {} : { [workflow.field]: workflow.live }
}

function routedLiveWhen(
  types: Record<string, CollectionModel>,
  collectionsUi: PresetModuleConfigOptions['collectionsUi'],
): Record<string, Record<string, string>> {
  const live: Record<string, Record<string, string>> = {}
  for (const name of [
    ...(types[PAGES_COLLECTION] === undefined ? [] : [PAGES_COLLECTION]),
    ...mountedCollections(types),
  ]) {
    const model = types[name]
    const conditions = model === undefined ? {} : liveWhenOf(name, model, collectionsUi?.[name])
    if (Object.keys(conditions).length > 0) live[name] = conditions
  }
  return live
}

function contentLiveWhen(
  types: Record<string, CollectionModel>,
  collectionsUi: PresetModuleConfigOptions['collectionsUi'],
): Record<string, unknown> {
  const liveWhen = routedLiveWhen(types, collectionsUi)
  const unfiltered = Object.fromEntries(
    Object.keys(liveWhen).flatMap((name) => {
      const names = collectionsUi?.[name]?.unfilteredPipelines
      return names === undefined || names.length === 0 ? [] : [[name, [...names]]]
    }),
  )
  return {
    ...(Object.keys(liveWhen).length === 0 ? {} : { liveWhen }),
    ...(Object.keys(unfiltered).length === 0 ? {} : { unfilteredPipelines: unfiltered }),
  }
}

function siteConfig(
  types: Record<string, CollectionModel>,
  options: PresetModuleConfigOptions,
  exportPaths: readonly string[],
): Record<string, unknown> {
  const pages = types[PAGES_COLLECTION]
  if (pages === undefined) return {}
  const routes: Record<string, Record<string, unknown>> = {
    [PAGES_COLLECTION]: {
      home: options.homeSlug ?? DEFAULT_HOME_SLUG,
      liveWhen: liveWhenOf(PAGES_COLLECTION, pages, options.collectionsUi?.[PAGES_COLLECTION]),
    },
  }
  const parentField = parentFieldOf(PAGES_COLLECTION, pages)
  if (parentField !== undefined && routes[PAGES_COLLECTION] !== undefined)
    routes[PAGES_COLLECTION].parentField = parentField
  const mounted = mountedCollections(types)
  for (const name of mounted) {
    const model = types[name]
    if (model !== undefined)
      routes[name] = { mount: true, liveWhen: liveWhenOf(name, model, options.collectionsUi?.[name]) }
  }
  return {
    routes,
    ...(mounted.length === 0 ? {} : { mounts: { type: 'settings', field: MOUNTS_FIELD } }),
    prefixPrimary: options.prefixPrimary ?? false,
    reservedPaths: [...RESERVED_PATHS, ...exportPaths],
    ...(options.paths?.maxCascade === undefined ? {} : { maxCascade: options.paths.maxCascade }),
  }
}

function mergedConfig(config: unknown, override: Record<string, unknown>): unknown {
  return typeof config === 'object' && config !== null ? { ...config, ...override } : { ...override }
}

function withoutKeys(values: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  const excluded = new Set(keys)
  return Object.fromEntries(Object.entries(values).filter(([key]) => !excluded.has(key)))
}

function workflowModuleEntry(
  enabled: boolean,
  types: Record<string, CollectionModel>,
  options: PresetModuleConfigOptions,
): ModuleEntry | undefined {
  if (!enabled) {
    if (options.workflow !== undefined)
      throw new Error(
        'presetModuleConfig: the workflow option needs the "workflow" feature – add it to features, or remove the option',
      )
    return undefined
  }
  return preset(WORKFLOW_MODULE, { collections: workflowCollections(types, options.collectionsUi, options.workflow) })
}

function workflowDefinitionsOf(entry: ModuleEntry, types: Record<string, CollectionModel>): WorkflowDefinitions {
  const resolved = resolveWorkflowDefinitions([entry], types)
  if (resolved === undefined) return {}
  if ('problem' in resolved) throw new Error(`presetModuleConfig: ${resolved.problem}`)
  return resolved.definitions
}

function applyModuleOverrides(
  modules: ModuleEntry[],
  overrides: Partial<Record<string, Record<string, unknown>>> | undefined,
): ModuleEntry[] {
  if (overrides === undefined) return modules
  const enabled = new Set(modules.map((entry) => entry.use))
  for (const use of Object.keys(overrides)) {
    if (!enabled.has(use)) throw new Error(`presetModuleConfig: overrides name module "${use}" which is not enabled`)
  }
  return modules.map((entry) => {
    const override = overrides[entry.use]
    if (override === undefined) return entry
    if (entry.defaults !== undefined) {
      const values = withoutKeys(entry.defaults.values, Object.keys(override))
      return {
        use: entry.use,
        defaults: { from: entry.defaults.from, values },
        config: mergedConfig(entry.config, override),
      }
    }
    return { use: entry.use, config: mergedConfig(entry.config, override) }
  })
}

function overriddenAttempts(override: Record<string, unknown> | undefined, preset: number): number {
  const attempts = override?.maxAttempts
  return typeof attempts === 'number' ? attempts : preset
}

function withQueueAttempts(queue: PresetEventsQueue | undefined, least: number): PresetEventsQueue | undefined {
  return (queue?.maxAttempts ?? QUEUE_DEFAULT_MAX_ATTEMPTS) >= least ? queue : { ...queue, maxAttempts: least }
}

function renderDependencies(queued: boolean, queue: PresetEventsQueue | undefined): Record<string, unknown> {
  if (!queued)
    return {
      render: 'background',
      rendererReadsDocument: true,
      maxAgeSeconds: DELIVERY_MAX_AGE_SECONDS,
      indexesDelayMs: INDEX_EXPORT_DELAYS.background,
    }
  return {
    render: 'events',
    rendererReadsDocument: true,
    maxAgeSeconds: DELIVERY_MAX_AGE_SECONDS,
    maxAttempts: queue?.maxAttempts ?? QUEUE_DEFAULT_MAX_ATTEMPTS,
    backoffSeconds: [...(queue?.backoffSeconds ?? QUEUE_DEFAULT_BACKOFF_SECONDS)],
  }
}

const LOCAL_START_SITE_ID = 'local-start'

function replicaSiteId(options: PresetModuleConfigOptions, replicating: boolean): string | undefined {
  const siteId = options.replication?.siteId
  if (siteId === undefined) return replicating && localStartRequested() ? LOCAL_START_SITE_ID : undefined
  if (typeof siteId !== 'string' || siteId === '')
    throw new Error(`presetModuleConfig: replication.siteId must be a non-empty string, not ${JSON.stringify(siteId)}`)
  if (!replicating) throw new Error('presetModuleConfig: replication.siteId needs the "replication" feature')
  return siteId
}

function assertNoLlmsSiteUrl(llms: PresetLlms | undefined): void {
  if (llms !== undefined && 'siteUrl' in llms) {
    throw new Error(
      "presetModuleConfig: llms.siteUrl is gone – sitemap.xml, llms.txt and every page's canonical link, og:url and og:image take the site URL from NUXT_PUBLIC_SITE_URL; remove llms.siteUrl and set NUXT_PUBLIC_SITE_URL instead",
    )
  }
}

function deliverySiteUrl(): string | undefined {
  const value = process.env.NUXT_PUBLIC_SITE_URL
  if (value === undefined || value === '') return undefined
  try {
    return normalizeSiteUrl(value)
  } catch (err) {
    throw new Error(
      `presetModuleConfig: NUXT_PUBLIC_SITE_URL "${value}" is not a site URL – ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    )
  }
}

function warnRobotsEnvIgnored(env: 'allow' | 'disallow', policy: 'allow' | 'disallow' | false): void {
  const set = policy === false ? 'is false and no robots.txt is written' : `sets robots.policy "${policy}"`
  collectHostWarning({
    check: 'preset/robots-env-ignored',
    message: `presetModuleConfig: KESTREL_ROBOTS_POLICY is "${env}" but is ignored, since the robots option of presetModuleConfig() ${set}`,
    hint: `remove ${policy === false ? 'robots: false' : 'robots.policy'} to let the variable decide, or unset KESTREL_ROBOTS_POLICY`,
  })
}

function robotsWithPolicy(robots: PresetRobots | undefined): PresetRobots {
  const configured = envRobots().policy
  if (robots === false) {
    if (configured !== undefined) warnRobotsEnvIgnored(configured, false)
    return false
  }
  if (robots?.policy !== undefined) {
    if (configured !== undefined && robots.policy !== configured) warnRobotsEnvIgnored(configured, robots.policy)
    return robots
  }
  if (configured !== undefined) return { ...robots, policy: configured }
  const policy = process.env.NODE_ENV === 'production' ? 'allow' : 'disallow'
  const crawlers =
    policy === 'allow'
      ? 'allows crawlers because this is a production build'
      : 'keeps crawlers out because this is not a production build'
  collectHostWarning({
    check: 'preset/robots-policy-unset',
    message: `presetModuleConfig: robots.policy is not set, so robots.txt ${crawlers}`,
    hint: 'set robots.policy or KESTREL_ROBOTS_POLICY',
  })
  return { ...robots, policy }
}

function warnWithoutSiteUrl(): void {
  collectHostWarning({
    check: 'preset/site-url-unset',
    message:
      'presetModuleConfig: NUXT_PUBLIC_SITE_URL is not set, so the site has no site URL: no sitemap.xml is written, llms.txt lists paths instead of URLs and pages carry no canonical link',
    hint: 'set NUXT_PUBLIC_SITE_URL to the public address of the site',
  })
}

function requireBuildAssetsPath(value: string): string {
  const path = value.replace(/(?<!\/)\/+$/, '')
  if (!path.startsWith('/') || path === '')
    throw new Error(
      `presetModuleConfig: buildAssetsPath must be a URL path below the root, such as "/_nuxt", not ${JSON.stringify(value)}`,
    )
  return path
}

export function presetModuleConfig(options: PresetModuleConfigOptions): ModuleEntry[] {
  const dataDir = requireOption(options.dataDir, 'dataDir')
  const blobstore = requireOption(options.blobstore, 'blobstore')
  const model = requireOption(options.model, 'model')
  const features = requireOption(options.features, 'features')
  const roles = requireOption(options.roles, 'roles')
  const bootstrap = requireOption(options.bootstrap, 'bootstrap')
  const recovery = options.recovery === undefined ? envRecovery() : options.recovery
  const recoveryConfig =
    recovery === undefined || recovery === null
      ? {}
      : { recovery: { username: recovery.username, passwordHash: recovery.passwordHash } }
  const accountRecovery =
    recovery?.roles === undefined
      ? recoveryConfig
      : { recovery: { username: recovery.username, passwordHash: recovery.passwordHash, roles: recovery.roles } }
  const declaredTypes = requireOption(model.types, 'model.types')
  const fieldTypes = options.fieldTypes ?? {}
  const types: Record<string, CollectionModel> = withDerivedBlockAliases(
    resolveStorageTypes(declaredTypes, fieldTypes, 'presetModuleConfig'),
    options.collectionsUi,
  )
  const [mediaAcceptProblem] = mediaAcceptOverrideFindings(declaredTypes, options.collectionsUi).problems
  if (mediaAcceptProblem !== undefined) throw new Error(`presetModuleConfig: ${mediaAcceptProblem}`)

  for (const locale of [
    ...(model.locales ?? []),
    ...(model.defaultLocale === undefined ? [] : [model.defaultLocale]),
  ]) {
    if ((RESERVED_PAGE_SEGMENTS as readonly string[]).includes(locale)) {
      throw new Error(
        `presetModuleConfig: locale "${locale}" is reserved (it would put pages under /${locale}/, which the server uses for ${locale})`,
      )
    }
  }

  const buildAssetsPath =
    options.buildAssetsPath === undefined ? envBuildAssetsPath() : requireBuildAssetsPath(options.buildAssetsPath)
  const enabled = new Set<Feature>([...features, 'ratelimit'])
  const transferred = enabled.has('transfer')
  const bulked = enabled.has('bulk')
  const leastAttempts = Math.max(
    transferred
      ? transferQueueConfig({
          routes: [],
          maxAttempts: overriddenAttempts(options.overrides?.[TRANSFER_MODULE], TRANSFER_DEFAULT_MAX_ATTEMPTS),
        }).maxAttempts
      : 0,
    bulked
      ? bulkQueueConfig({
          routes: [],
          maxAttempts: overriddenAttempts(options.overrides?.[BULK_MODULE], BULK_DEFAULT_MAX_ATTEMPTS),
        }).maxAttempts
      : 0,
  )
  const eventsQueue = withQueueAttempts(options.eventsQueue, leastAttempts)
  const { publishInLane, ...queueConfig } = eventsQueue ?? {}
  if (publishInLane === true && (!enabled.has('eventsQueue') || !enabled.has('delivery'))) {
    throw new Error('presetModuleConfig: eventsQueue.publishInLane needs the "eventsQueue" and "delivery" features')
  }
  const transfer = transferred
    ? presetTransferConfig({
        features,
        collections: types,
        ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
        blockFields:
          options.transfer?.blockFields ??
          hiddenBlockFields({
            collections: declaredTypes,
            ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
          }),
      })
    : undefined
  const copyCollections =
    enabled.has('revisions') && options.revisions?.workingCopy !== undefined && options.revisions.workingCopy !== false
      ? workingCopiesOption(options.revisions.workingCopy, types, options.collectionsUi)
      : []
  const firstEntry = workflowModuleEntry(enabled.has('workflow'), types, options)
  const firstDefinitions = firstEntry === undefined ? undefined : workflowDefinitionsOf(firstEntry, types)
  const unlocked =
    firstDefinitions === undefined
      ? {}
      : unlockedLiveStates(
          workflowCollections(types, options.collectionsUi, options.workflow),
          firstDefinitions,
          copyCollections,
        )
  const workflowEntry =
    Object.keys(unlocked).length === 0
      ? firstEntry
      : preset(WORKFLOW_MODULE, {
          collections: { ...workflowCollections(types, options.collectionsUi, options.workflow), ...unlocked },
        })
  const workflowDefinitions =
    workflowEntry === firstEntry
      ? firstDefinitions
      : workflowEntry === undefined
        ? undefined
        : workflowDefinitionsOf(workflowEntry, types)
  const workflowLive = workflowDefinitions === undefined ? {} : workflowLiveValues(workflowDefinitions)
  const bulk = bulked
    ? presetBulkConfig({
        features,
        collections: types,
        ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
        modules: [
          { use: MEDIA_MODULE, config: { ...trashRetention(options.media), ...options.overrides?.[MEDIA_MODULE] } },
          ...(workflowEntry === undefined ? [] : [workflowEntry]),
        ],
      })
    : undefined
  const databaseFile = presetDatabaseFile(dataDir)
  const session = { ...DEFAULT_SESSION, ...options.session }
  assertNoLlmsSiteUrl(options.llms)
  const search: PresetSearch | undefined =
    options.search === undefined || options.search === false ? undefined : options.search === true ? {} : options.search
  if (search !== undefined && !enabled.has('delivery'))
    throw new Error(
      'presetModuleConfig: search needs the "delivery" feature, whose export writes the index files – add it to features, or remove the option',
    )
  const data = options.data !== undefined && Object.keys(options.data.collections).length > 0 ? options.data : undefined
  if (data !== undefined && !enabled.has('delivery'))
    throw new Error(
      'presetModuleConfig: data names collections to publish, but the "delivery" feature is off, so nothing would write the files (fix: add "delivery" to features, or remove data)',
    )
  if (search === undefined) refuseSearchWhileOff(data)
  const { labels: searchLabels, ...searchLimits } = search ?? {}
  const searchCollections =
    search === undefined
      ? {}
      : searchCollectionsConfig({
          types,
          locales: model.locales,
          collectionsUi: options.collectionsUi,
          labels: searchLabels,
          data,
        })
  const exportPaths = [
    ...(search === undefined ? [] : [SEARCH_INDEX_PATH]),
    ...(data === undefined ? [] : [DATA_FILE_PATH]),
  ]
  const publicCopy = enabled.has('delivery') ? { publicCopy: { prefix: SITE_PREFIX } } : {}
  const mediaAllowedTypes = options.media?.allowedTypes ?? DEFAULT_MEDIA_ALLOWED_TYPES
  const mediaDeniedTypes = options.media?.deniedTypes ?? DEFAULT_MEDIA_DENIED_TYPES
  const storageMigrations = envStorageMigrations()

  const modules: ModuleEntry[] = [{ use: blobstore.use, config: blobstore.config }]

  const siteId = replicaSiteId(options, enabled.has('replication'))
  if (enabled.has('replication')) {
    modules.push(
      preset(
        '@michaelthielemann/kestrel-replication-sqlite',
        { file: databaseFile, ...(siteId === undefined ? {} : { siteId }) },
        { ...options.replication },
      ),
    )
  }
  modules.push(preset('@michaelthielemann/kestrel-persistence-sqlite', { file: databaseFile }))
  if (enabled.has('sanitizeSvg')) modules.push({ use: SANITIZE_SVG_MODULE, config: {} })

  modules.push(
    preset(
      MEDIA_MODULE,
      {
        prefix: MEDIA_PREFIX,
        publicPath: MEDIA_PUBLIC_PATH,
        allowedTypes: mediaAllowedTypes,
        deniedTypes: mediaDeniedTypes,
        maxBytes: options.media?.maxBytes ?? DEFAULT_MEDIA_MAX_BYTES,
        ...(model.locales === undefined ? {} : { locales: [...model.locales] }),
        ...(model.defaultLocale === undefined ? {} : { defaultLocale: model.defaultLocale }),
        ...publicCopy,
        storageMigrations,
        ...trashRetention(options.media),
        ...(options.media?.replaceOriginals === true ? { [MEDIA_REPLACE_KEY]: true } : {}),
        ...(enabled.has('images') ? { maxPixels: imagePixelLimit(options.overrides) } : {}),
      },
      { ...options.media },
    ),
  )

  if (enabled.has('images')) {
    modules.push(preset(IMAGES_MODULE, { publicPath: MEDIA_PUBLIC_PATH, ...publicCopy, storageMigrations }))
  }

  modules.push(
    preset(
      '@michaelthielemann/kestrel-authn-multi',
      {
        identifier: session.identifier,
        minPasswordLength: session.minPasswordLength,
        sessionTtlSeconds: session.sessionTtlSeconds,
        ...(session.idleTimeoutSeconds === undefined ? {} : { idleTimeoutSeconds: session.idleTimeoutSeconds }),
        secureCookie: session.secureCookie,
        bootstrap: {
          username: bootstrap.username,
          passwordHash: bootstrap.passwordHash,
          roles: bootstrap.roles ?? ['admin'],
        },
        storageMigrations,
        ...accountRecovery,
      },
      { ...options.session },
    ),
  )
  modules.push(
    preset('@michaelthielemann/kestrel-authz-roles', {
      roles: transferred
        ? withTransferRights(withMediaListing(roles.roles), bootstrap.roles ?? ['admin'])
        : withMediaListing(roles.roles),
      anonymous: roles.anonymous,
      anonymousFields: withConsumerGrants(
        anonymousFieldGrants(
          { ...(model.locales === undefined ? {} : { locales: model.locales }), types },
          features,
          roles.anonymous,
          options.pipelines,
          options.media?.replaceOriginals === true,
          search !== undefined,
          data !== undefined,
        ),
        roles.anonymousFields,
      ),
      ...(roles.fields === undefined ? {} : { fields: roles.fields }),
      ...presetAuthzPipelines(features, options.pipelines),
    }),
  )
  modules.push(
    preset('@michaelthielemann/kestrel-content-default', {
      rejectNullRequired: false,
      ...(model.locales === undefined ? {} : { locales: [...model.locales] }),
      ...(model.defaultLocale === undefined ? {} : { defaultLocale: model.defaultLocale }),
      types: contentTypesOf(types, workflowDefinitions),
      ...contentIndexes(types),
      ...(model.renames === undefined ? {} : { renames: model.renames }),
      ...(model.dropped === undefined ? {} : { dropped: model.dropped }),
      ...(model.droppedLocales === undefined ? {} : { droppedLocales: [...model.droppedLocales] }),
      ...contentLiveWhen(types, options.collectionsUi),
      ...(enabled.has('trash')
        ? {
            trashRetentionDays: collectionTrashRetention(options.trash),
            ...(options.trash?.recordActor === true ? { trashRecordsActor: true } : {}),
          }
        : {}),
    }),
  )
  modules.push(
    preset('@michaelthielemann/kestrel-site-default', siteConfig(types, options, exportPaths), {
      prefixPrimary: options.prefixPrimary,
      maxCascade: options.paths?.maxCascade,
      routes: { [PAGES_COLLECTION]: { home: options.homeSlug } },
    }),
  )

  const schemas = presetSchemas({
    features,
    collections: declaredTypes,
    fieldTypes,
    ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
  })
  if (enabled.has('references')) {
    const validated = schemasOf(options.overrides?.[VALIDATE_JSONSCHEMA_MODULE]) ?? schemas
    const indexed = referenceSchemas({
      features,
      collections: declaredTypes,
      fieldTypes,
      schemas: validated,
      ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
    })
    const accept = referenceAccept({
      collections: declaredTypes,
      ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
    })
    modules.push(
      preset(REFERENCES_MODULE, {
        ...referencesConfig(types, indexed, accept),
        ...(transferred ? { richtextLinks: true } : {}),
      }),
    )
  }
  if (enabled.has('links')) modules.push(preset('@michaelthielemann/kestrel-links-default', { ...DEFAULT_LINKS }))

  modules.push(
    preset(VALIDATE_JSONSCHEMA_MODULE, {
      schemas,
      watch: process.env.NODE_ENV !== 'production',
    }),
  )

  if (enabled.has('delivery')) {
    const siteUrl = deliverySiteUrl()
    if (siteUrl === undefined) warnWithoutSiteUrl()
    modules.push({ use: '@michaelthielemann/kestrel-renderer-nuxt', config: {} })
    modules.push(
      preset(
        '@michaelthielemann/kestrel-delivery-static',
        {
          types: deliveryTypes(
            types,
            hiddenBlockFields({
              collections: declaredTypes,
              ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
            }),
            { ...declaredLiveValues(types, options.collectionsUi), ...workflowLive },
          ),
          prefix: SITE_PREFIX,
          prefixPrimary: options.prefixPrimary ?? false,
          reservedPaths: [...RESERVED_PATHS, ...exportPaths],
          ...(search === undefined
            ? {}
            : {
                search: {
                  enabled: true,
                  ...searchLimits,
                  ...(Object.keys(searchCollections).length === 0 ? {} : { collections: searchCollections }),
                },
              }),
          ...(data === undefined
            ? {}
            : {
                data: deliveryDataConfig(data, {
                  declared: declaredTypes,
                  collectionsUi: options.collectionsUi,
                  workflowLive,
                }),
              }),
          ...(options.unlistedPaths === undefined ? {} : { unlistedPaths: [...options.unlistedPaths] }),
          ...(siteUrl === undefined ? {} : { siteUrl }),
          ...(options.sitemap === undefined ? {} : { sitemap: options.sitemap }),
          ...(options.redirectedFiles === undefined ? {} : { redirectedFiles: options.redirectedFiles }),
          robots: robotsWithPolicy(options.robots),
          llms: {
            full: options.llms?.full ?? true,
            headings: options.llms?.headings ?? llmsHeadings(types, options.collectionsUi),
          },
          dependencies: renderDependencies(enabled.has('eventsQueue'), eventsQueue),
        },
        {
          prefixPrimary: options.prefixPrimary,
          sitemap: options.sitemap,
          redirectedFiles: options.redirectedFiles,
          robots: options.robots,
          llms: options.llms,
          search: options.search === true ? { enabled: true } : options.search,
          unlistedPaths: options.unlistedPaths,
          data: data === undefined ? undefined : { warnBytes: data.warnBytes, collections: data.collections },
        },
      ),
    )
  }

  if (
    options.revisions?.workingCopy !== undefined &&
    options.revisions.workingCopy !== false &&
    !enabled.has('revisions')
  ) {
    throw new Error('presetModuleConfig: revisions.workingCopy needs the feature "revisions"')
  }
  if (enabled.has('revisions')) {
    const live = liveStatesOf(
      types,
      options.collectionsUi,
      options.overrides?.['@michaelthielemann/kestrel-revisions-default'],
    )
    const { workingCopy, ...revisionOptions } = options.revisions ?? {}
    const copies = workingCopiesOption(workingCopy, types, options.collectionsUi)
    modules.push(
      preset(
        '@michaelthielemann/kestrel-revisions-default',
        {
          ...(options.revisions?.keep === undefined ? {} : { keep: options.revisions.keep }),
          ...(options.revisions?.maxSnapshotBytes === undefined
            ? {}
            : { maxSnapshotBytes: options.revisions.maxSnapshotBytes }),
          ...(options.revisions?.pruneOnWrite === undefined ? {} : { pruneOnWrite: options.revisions.pruneOnWrite }),
          ...(options.revisions?.maxLimit === undefined ? {} : { maxLimit: options.revisions.maxLimit }),
          ...(live === undefined ? {} : live),
          ...(copies.length === 0 ? {} : { workingCopies: copies }),
        },
        { ...revisionOptions },
      ),
    )
  }

  if (workflowEntry !== undefined) modules.push(workflowEntry)
  if (enabled.has('redirects'))
    modules.push(
      preset('@michaelthielemann/kestrel-redirects-default', {
        prefix: SITE_PREFIX,
        reservedPaths: [...servedPathPrefixes(buildAssetsPath), ...exportPaths],
        ...(enabled.has('delivery') ? { waitForDelivery: true } : {}),
      }),
    )
  for (const key of ['recordChanges', 'recordTransferFailures']) {
    if (options.audit !== undefined && Object.hasOwn(options.audit, key)) {
      throw new Error(
        `presetModuleConfig: audit.${key} is not a module setting – pass audit: { ${key} } to definePreset()`,
      )
    }
  }
  if (enabled.has('audit')) {
    modules.push(
      preset(
        '@michaelthielemann/kestrel-audit-persistence',
        {
          ...(options.audit?.retentionDays === undefined ? {} : { retentionDays: options.audit.retentionDays }),
          ...(options.audit?.recordAttemptedUsername === undefined
            ? {}
            : { recordAttemptedUsername: options.audit.recordAttemptedUsername }),
        },
        { ...options.audit },
      ),
    )
  }
  modules.push({ use: '@michaelthielemann/kestrel-events-inmemory', config: {} })
  modules.push(
    enabled.has('eventsQueue')
      ? preset(
          '@michaelthielemann/kestrel-events-queue',
          {
            ...queueConfig,
            relayPipelines: relayPipelinesFor(features, { publishInLane }),
            lanes: {
              ...lanesFor(features, {
                publishInLane,
                replaceOriginals: options.media?.replaceOriginals === true,
                search: search !== undefined,
                data: data !== undefined,
              }),
              ...(transfer === undefined ? {} : transferQueueConfig(transfer).lanes),
              ...(bulk === undefined ? {} : bulkQueueConfig(bulk).lanes),
            },
            delayMs: delaysFor(features, {
              search: search !== undefined,
              data: data !== undefined,
              pages: 'pages' in options.model.types,
            }),
          },
          { ...queueConfig },
        )
      : { use: '@michaelthielemann/kestrel-events-direct', config: {} },
  )
  const mfaOptions = options.mfa ?? {}
  const mfaKeys: SigningKeys | undefined = enabled.has('mfa')
    ? {
        secretKey: mfaOptions.secretKey ?? mfaKey(),
        ...(mfaOptions.previousSecretKeys === undefined ? {} : { previousSecretKeys: mfaOptions.previousSecretKeys }),
      }
    : undefined
  const ownDeviceKey = options.ratelimit?.deviceCookies?.secretKey
  const deviceSigning: SigningKeys = ownDeviceKey === undefined ? deviceKeys(mfaKeys) : { secretKey: ownDeviceKey }
  const previousDeviceKeys = options.ratelimit?.deviceCookies?.previousSecretKeys ?? deviceSigning.previousSecretKeys
  modules.push(
    preset(
      '@michaelthielemann/kestrel-ratelimit-memory',
      {
        buckets: {
          login: layerBucket('login', session.identifier, options.ratelimit?.login),
          loginAccount: layerBucket(
            'loginAccount',
            session.identifier,
            options.ratelimit?.loginAccount,
            options.ratelimit?.knownDevice,
          ),
          passwordCheck: layerBucket('passwordCheck', session.identifier, options.ratelimit?.passwordCheck),
        },
        deviceCookies: {
          secretKey: deviceSigning.secretKey,
          ...(previousDeviceKeys === undefined ? {} : { previousSecretKeys: previousDeviceKeys }),
          ...(options.ratelimit?.deviceCookies?.maxAgeSeconds === undefined
            ? {}
            : { maxAgeSeconds: options.ratelimit.deviceCookies.maxAgeSeconds }),
          secure: session.secureCookie,
        },
      },
      {
        buckets: {
          login: options.ratelimit?.login,
          loginAccount: { ...options.ratelimit?.loginAccount, knownDevices: options.ratelimit?.knownDevice },
          passwordCheck: options.ratelimit?.passwordCheck,
        },
        deviceCookies: options.ratelimit?.deviceCookies,
      },
    ),
  )
  if (mfaKeys !== undefined) {
    const mfa = mfaOptions
    modules.push(
      preset(
        '@michaelthielemann/kestrel-mfa-totp',
        {
          ...mfaKeys,
          ...(mfa.issuer === undefined ? {} : { issuer: mfa.issuer }),
          ...(mfa.enforce === undefined ? {} : { enforce: mfa.enforce }),
          ...recoveryConfig,
        },
        { ...mfa },
      ),
    )
  }
  if (enabled.has('insights')) modules.push({ use: '@michaelthielemann/kestrel-insights', config: {} })
  const inLists = presenceInLists(options.presence, enabled.has('presence'))
  if (enabled.has('presence'))
    modules.push({ use: '@michaelthielemann/kestrel-presence-memory', config: inLists ? { peek: true } : {} })
  if (enabled.has('inbox')) {
    modules.push(
      preset(
        INBOX_MODULE,
        {
          types: inboxTypes([
            ...(mfaKeys === undefined ? [] : [{ use: MFA_MODULE }]),
            ...(transferred ? [{ use: TRANSFER_MODULE }] : []),
            ...(bulked ? [{ use: BULK_MODULE }] : []),
            ...(enabled.has('workflow') ? [{ use: WORKFLOW_MODULE }] : []),
          ]),
          ...(options.inbox?.retentionDays === undefined ? {} : { retentionDays: options.inbox.retentionDays }),
          ...(options.inbox?.maxPerUser === undefined ? {} : { maxPerUser: options.inbox.maxPerUser }),
        },
        { ...options.inbox },
      ),
    )
  }
  if (enabled.has('migrations')) {
    const migrations = requireOption(options.migrations, 'migrations')
    modules.push(
      preset(
        '@michaelthielemann/kestrel-migrations-default',
        {
          migrations: [...migrations.migrations],
          liveWhen: migrationLiveWhen(types, options.collectionsUi, workflowLive),
          ...(migrations.mode === undefined ? {} : { mode: migrations.mode }),
        },
        { ...migrations },
      ),
    )
  }

  if (transfer !== undefined) modules.push(preset(TRANSFER_MODULE, { ...transfer }))
  if (bulk !== undefined) modules.push(preset(BULK_MODULE, { ...bulk }))

  const merged = withPrivatePrefixes(applyModuleOverrides(modules, options.overrides), PRESET_SOURCE)
  assertSvgSanitized(merged)
  return merged
}
