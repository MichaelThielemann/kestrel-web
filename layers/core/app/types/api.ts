import type { ApplyResult, Migrations } from '@michaelthielemann/kestrel-contracts/migrations'
import type { Document as PersistedDocument } from '@michaelthielemann/kestrel-contracts/persistence'
import type { Ok } from '@michaelthielemann/kestrel/result'
import type { RestoreReport, Revision, RevisionAuthor, RevisionKind, RevisionPage, RevisionSummary } from '@michaelthielemann/kestrel-contracts/revisions'
import type { Feature } from '#kestrel/pipelines'
import type { components, operations } from './openapi.generated'
import type { AdminCollection, Capability } from './kestrel'

export type { RestoreReport, Revision, RevisionAuthor, RevisionKind, RevisionPage, RevisionSummary }

type ResponseOf<Operation extends keyof operations, Status extends keyof operations[Operation]['responses']> =
  operations[Operation]['responses'][Status] extends { content: { 'application/json': infer Body } } ? Body : never

type Schemas = components['schemas']

/** The documented answer of an operation to a caller whose roles keep every field. */
export type FullOf<Operation extends keyof Schemas & keyof operations> = Schemas[Operation]

/** The operations that document an answer for a caller without a session: the reads ending with `authz.fields`. */
export type AnonymousOperation = { [Operation in keyof operations & string]: `${Operation}.anonymous` extends keyof Schemas ? Operation : never }[keyof operations & string]

/** The documented answer of an operation to a caller without a session: only the fields the anonymous grant keeps. */
export type AnonymousOf<Operation extends AnonymousOperation> = Schemas[`${Operation}.anonymous` & keyof Schemas]

type OkValue<T> = T extends Ok<infer V> ? V : never

type Returns<F extends (...args: never[]) => unknown> = OkValue<Awaited<ReturnType<F>>>

export interface ApiFieldError {
  field: string
  message: string
  /** Why `site-default` refuses the path of this field: `taken`, `reserved` or `locale`; absent from older backends and from other steps. */
  reason?: string
  /** The refused path and its locale, next to `reason`. */
  path?: string
  locale?: string
  /** The locale code that starts the refused path, for reason `locale`. */
  segment?: string
  /** The reserved path the refused path lies under, for reason `reserved`. */
  reservedPath?: string
}

/** The code behind the `reason` text of a path preview: `taken`, `reserved`, `locale`, `parentWithoutSlug` or `parentMissing`; absent from older backends. */
export interface PathReasonDetail {
  code: string
  /** The locale code that starts the path, for code `locale`. */
  segment?: string
  /** The reserved path the path lies under, for code `reserved`. */
  reservedPath?: string
}

export interface ApiRefProblem { field: string; to: string; id: string }

export interface ApiSchemaProblem { path: string; message: string }

/** A document that already holds a public path a save would take, from `site-default`'s `CONFLICT` answer. */
export interface ApiPathConflict {
  path: string
  locale: string
  type: string
  id: string
  label: string
  /** The document whose path collides, when the save moved it along (a subpage, a mounted document). */
  moving?: { type: string; id: string }
}

export interface ApiErrorDetails {
  fields?: ApiFieldError[]
  conflicts?: ApiPathConflict[]
  refs?: ApiRefProblem[]
  problems?: ApiSchemaProblem[]
  referrers?: ReferenceTo[]
  referenced?: string[]
  retryAfterSeconds?: number
  /** The size of the snapshot a restore found missing: the version was too large to store. */
  bytes?: number
  /** The role names a save carried that are not among the roles the backend is configured with. */
  unknown?: string[]
  /** The rejected rule of a redirects save: the 1-based position in the list, the field, a stable reason and the offending path. */
  row?: number
  field?: string
  reason?: string
  path?: string
  /** The pipeline whose atomic group ran out of time, beside `reason: "scope-timeout"`. */
  pipeline?: string
  /** The stored `updatedAt` of a write refused as stale; `null` for a single type that was never stored. */
  updatedAt?: number | null
  /** The dimensions of an image refused with `reason: 'too-many-pixels'`, and the most pixels (width times height) an upload may have. */
  width?: number
  height?: number
  maxPixels?: number
}

/** What `redirects-default` gives as the reason of a rejected or skipped redirect rule. */
export type RedirectRuleReason = ResponseOf<'publishAllPages', 200>['redirects']['skippedRules'][number]['reason']

export interface ApiErrorBody { error: string; code: string; retryable: boolean; runId?: string; step?: string; details?: ApiErrorDetails }

export interface Identity { id: string; claims: { username: string; roles: string[] } }
export interface LoginResponse { token: string; identity: Identity }

export type User = ResponseOf<'getUser', 200>

export type UserDeleteResponse = ResponseOf<'deleteUser', 200>
export type UserReassignTarget = NonNullable<UserDeleteResponse['reassignTo']>

export interface ListPage<T> { items: T[]; total: number }

/** A stored document as a caller without a session receives it: no timestamps. */
export interface PublicDocument extends PersistedDocument {
  _locales?: Record<string, string>

  _translations?: Record<string, boolean>
}

export interface Document extends PublicDocument {
  createdAt: number
  updatedAt: number
}

export type PageStatus = 'draft' | 'finished' | 'published'

export interface PageSeo {
  title?: string
  description?: string
  noindex?: boolean
}

interface PublicPageFields extends PublicDocument {
  slug: string | null
  title: string | null
  body: BlockNode[] | null
  seo: PageSeo | null

  status: PageStatus | null
  shareImage: string | null
  layout?: string | null
  _paths?: Record<string, string | null>
}

type NamedKeys<T> = keyof { [K in keyof T as string extends K ? never : number extends K ? never : K]: T[K] }

type AnonymousPage = Exclude<AnonymousOf<'resolvePage'>, { redirect: unknown } | { route: unknown }>

type MatchesAnonymousPage<T> = [Exclude<NamedKeys<T>, keyof AnonymousPage>] extends [never] ? ([Extract<'createdAt' | 'updatedAt', keyof AnonymousPage>] extends [never] ? T : never) : never

/**
 * A page as a public page's data carries it for every visitor, signed in or not: the page without its
 * timestamps. It is `never` when a field it names is missing from the anonymous `resolvePage` answer the API
 * documents, or when that answer carries the timestamps.
 */
export type PublicPageDocument = MatchesAnonymousPage<PublicPageFields>

export interface PageDocument extends PublicPageFields {
  createdAt: number
  updatedAt: number

  /** Editor-only: a block instance's alias, by block id. Never in the anonymous answer. */
  blockAliases?: Record<string, string>
}

export type RedirectHit = Extract<FullOf<'resolvePage'>, { redirect: unknown }>['redirect']

/** `resolvePage`'s answer for a path that belongs to a mounted collection: fetch it from `GET /routes/<type>/<path>`. */
export interface RouteHint { route: { type: string } }

export type SiteResponse = PageDocument | { redirect: RedirectHit } | RouteHint

/** What the public layer keeps of a `/site/*` answer: a public page, a redirect hit or a route hint. */
export type PublicSiteResponse = PublicPageDocument | { redirect: RedirectHit } | RouteHint

export interface RedirectRule { from: string; to: string; status?: string }

export interface RedirectsDocument extends Document {
  rules: RedirectRule[] | null
}

export interface PublicRedirectRule { from: string; pattern: string; target: string; status: number }

export interface SettingsDocument extends Document {
  title: string | null
  description?: unknown
  navigation: unknown
  titleSeparator?: unknown
  titlePosition?: unknown
}

export interface BlockNode {
  id?: string
  type: string
  props?: Record<string, unknown>
  slots?: Record<string, BlockNode[]>
  /** Marks a block an editor hid: it stays stored and is never delivered to visitors. Absent on a visible block, never `false`. */
  hidden?: true
}

type MediaItemResponse = FullOf<'getMedia'>

export type Provenance = MediaItemResponse['provenance']

export type ProvenanceOrigin = Provenance['origin']

export type MediaVariant = MediaItemResponse['variants'][number]

export type MediaVariantCounts = MediaItemResponse['variantCounts']

/** A rectangle normalised to 0..1 on the original after its EXIF orientation: `x`/`y` its top-left corner; a focus with `w` and `h` of 0 is a point. */
export type MediaRect = NonNullable<MediaItemResponse['focus']>

/** An image's focus, its manual crops by reduced ratio key, the oriented original's dimensions and, per ratio of the `cover` sizes, the crop it renders with. */
export type MediaFraming = MediaItemResponse['framing']

/** One ratio of the `cover` sizes in `MediaFraming.ratios`. */
export type MediaFramingRatio = MediaFraming['ratios'][number]

export type MediaItem = MediaItemResponse

export type MediaFolder = ResponseOf<'listMediaFolders', 200>[number]

export type MediaFolderRenameResponse = ResponseOf<'renameMediaFolder', 200>

export interface MediaFolderDeleteResponse { ok: boolean; removed: number }

/** One page of `GET /media/trash`: trashed items with no public path, newest first. */
export type MediaTrashPage = ResponseOf<'listMediaTrash', 200>

export type MediaTrashItem = MediaTrashPage['items'][number]

/** The answer of `POST /media/trash`: per id moved, already trashed (`unchanged`) or skipped with a reason. */
export type MediaTrashResponse = ResponseOf<'trashMedia', 200>

export type MediaTrashFolderResponse = ResponseOf<'trashMediaFolder', 200>

/** The answer of `POST /media/trash/restore`, including the items that came back under a new display name. */
export type MediaRestoreResponse = ResponseOf<'restoreMedia', 200>

/** The answer of `POST /media/trash/purge` and `POST /media/trash/empty`; a referenced item is skipped with reason `referenced`. */
export type MediaPurgeResponse = ResponseOf<'purgeMedia', 200>

export interface ReferenceTo {
  type: string
  field: string
  id: string
  /** The content locales under which the document holds the reference, sorted; empty when a field that is not localized holds it, so it holds in every locale. An older kestrel leaves it out. */
  locales?: string[]
}

export interface BrokenReference {
  fromType: string
  fromId: string
  field: string
  locale: string | null
  toTarget: string
  toId: string
  broken: boolean
  checkedAt: number
}

export interface BrokenLink {
  url: string
  fromType: string
  fromId: string
  field: string
  locale: string | null
  ok: boolean
  status: number | null
  error: string | null
  checkedAt: number
}

export type RebuildReport = ResponseOf<'rebuildReferences', 200>

export type PathPreview = ResponseOf<'previewPagePath', 200> & { reasonDetail?: PathReasonDetail | null }

export type PathsRebuildReport = ResponseOf<'rebuildPaths', 200>

export type AutoRedirect = ResponseOf<'listAutoRedirects', 200>[number]

export type PageTreeNode = ResponseOf<'pageTree', 200>[number]

export type PublishStatusEntry = ResponseOf<'pagePublishStatus', 200>[number]

export type DeliveryState = PublishStatusEntry['state']

export type DeliveryEntry = Omit<PublishStatusEntry, 'updatedAt'>

export type EventRelayStatus = ResponseOf<'createPage', 200>['_events']

export type EventDeliveryStatus = ResponseOf<'eventsDeliveryStatus', 200>

export interface RevisionDetail extends Revision {
  restore?: RestoreReport
}

export type RevisionRestoreResponse = Document & { restore?: RestoreReport; _events?: EventRelayStatus }

/** What "Re-render all pages" answers: how many page outputs it marked for a re-render in the background. */
export interface PublishAllReport { marked: number }

/** The static delivery's re-render backlog: `stale` outputs wait, `failed` gave up after every attempt, `unknown` were rendered before their dependencies were recorded. */
export type StaleStatus = ResponseOf<'pagesStaleStatus', 200>

export type RetryStaleReport = ResponseOf<'retryStalePages', 200>

export type ReplicationStatus = ResponseOf<'replicationStatus', 200>

/** One hint of the replication's health: a stable `code` and the server's English `text`. */
export type ReplicationStatusNote = ReplicationStatus['notes'][number]

/** The replication status as an older kestrel sends it (no `note`, no `notes`) or a current one (`note` joins the `text` of every entry of `notes`). */
export type ReplicationStatusWithNote = Omit<ReplicationStatus, 'note' | 'notes'> & { note?: string | null, notes?: ReplicationStatusNote[] }

export type ReplicationPoint = ResponseOf<'replicationPoints', 200>[number]

export type RestorePointKind = ReplicationPoint['kind']

export type ReplicationSnapshotResult = ResponseOf<'replicationSnapshot', 200>

export type ReplicationRestoreResult = ResponseOf<'replicationRestore', 200>

export type MediaExportReport = ResponseOf<'exportMedia', 200>

type ImagesStatusResponse = ResponseOf<'imagesStatus', 200>

export type ImageSizeRow = ImagesStatusResponse['sizes'][number]

export type ImagesJob = NonNullable<ImagesStatusResponse['job']>

/** A failed variant as an older kestrel sends it (no `code`) or a current one. */
export type ImagesFailedVariant = Omit<ImagesStatusResponse['failed']['recent'][number], 'code'> & { code?: ImagesStatusResponse['failed']['recent'][number]['code'] }

export interface ImagesStatus {
  sizes: ImageSizeRow[]
  job: ImagesJob | null
  orphaned: { sizes: string[]; variants: number }
  failed?: { variants: number; recent: ImagesFailedVariant[] }
}

export type ImagesPruneResult = ResponseOf<'pruneImages', 200>

export type ImagesRetryFailedResult = ResponseOf<'retryFailedImages', 200>

export interface MediaReconcileReport { blobsWithoutRow: string[]; rowsWithoutBlob: string[] }

export interface MediaPublicSync { written: number; removed: number; missing: number }

export interface MediaRepairPublicReport { _publicMedia: MediaPublicSync; _publicVariants?: MediaPublicSync & { planned: number } }

export type { LedgerEntry as MigrationLedgerEntry, PendingMigration } from '@michaelthielemann/kestrel-contracts/migrations'
export type MigrationsListResult = Returns<Migrations['list']>
export type MigrationsDryRunResult = Extract<ApplyResult, { dry: true }>
export type MigrationsDryRunChange = MigrationsDryRunResult['changes'][number]
export type MigrationsApplyResult = Exclude<ApplyResult, { dry: true }>

export type JsonSchema = Record<string, unknown>

export interface InsightsStepDescription {
  summary: string
  reads: string[]
  writes: string[]
  input?: JsonSchema
  output?: JsonSchema
  extendsOutput?: JsonSchema
  extendsItems?: JsonSchema
  query?: Record<string, JsonSchema>
  errors?: Record<string, string>
  security?: 'required' | 'optional'
  multipart?: boolean
  binary?: boolean
}

export type InsightsVariableType = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object' | 'record' | 'enum' | 'union' | 'literal' | 'function' | 'unknown'

export interface InsightsConfigVariable {
  path: string
  type: InsightsVariableType
  required: boolean
  default?: unknown
  secret: boolean
  set: boolean
  status?: 'set' | 'default' | 'missing'
  source?: string
  value?: unknown
  redacted?: boolean
}

type InsightsManifestBody = ResponseOf<'insightsManifest', 200>

export type InsightsModule = Omit<InsightsManifestBody['modules'][number], 'config'> & { config: { schema: JsonSchema; variables: InsightsConfigVariable[] } }

export interface InsightsStep {
  name: string
  module: string
  factory: boolean
  description: InsightsStepDescription | null
}

export type InsightsPipelineStep = InsightsManifestBody['pipelines'][number]['steps'][number]

export interface InsightsPipeline { name: string; steps: InsightsPipelineStep[] }

export type InsightsHttpTrigger = InsightsManifestBody['triggers']['http'][number]
export type InsightsEventTrigger = InsightsManifestBody['triggers']['events'][number]
export type InsightsCronTrigger = InsightsManifestBody['triggers']['crons'][number]

export type InsightsBootWarning = InsightsManifestBody['warnings'][number]

export interface InsightsManifest {
  generatedAt: number
  core: { version: string }
  contracts: string[]
  modules: InsightsModule[]
  steps: InsightsStep[]
  pipelines: InsightsPipeline[]
  triggers: { http: InsightsHttpTrigger[]; events: InsightsEventTrigger[]; crons: InsightsCronTrigger[] }
  warnings: InsightsBootWarning[]
}

type InsightsStatsBody = ResponseOf<'insightsStats', 200>

export type InsightsPipelineStats = InsightsStatsBody['pipelines'][number]
export type InsightsStepStats = InsightsStatsBody['steps'][number]
export type InsightsEventStats = InsightsStatsBody['events'][number]
export type InsightsRatelimitBucket = InsightsStatsBody['ratelimit'][number]

export type InsightsRecentFailure = NonNullable<InsightsStatsBody['recentFailures']>[number]

export interface InsightsStats {
  generatedAt: number
  process: { pid: number; startedAt: number; uptimeMs: number }
  runs: { active: number; total: number; failed: number; errors: number }
  pipelines: InsightsPipelineStats[]
  steps: InsightsStepStats[]
  events: InsightsEventStats[]
  ratelimit: InsightsRatelimitBucket[]
  recentFailures?: InsightsRecentFailure[]
}

export interface EventsQueueStatus {
  pending: number
  running: number
  dead: number
  done24h: number
  oldestPendingAt: number | null
  worker: { running: boolean; lastTickAt: number | null }
}

export type DeadEventsResponse = ResponseOf<'eventsDead', 200>
export type DeadEvent = DeadEventsResponse['items'][number]
export interface EventsRetryResult { retried: number }

/** Where the effective robots.txt policy comes from: the project's configuration, `KESTREL_ROBOTS_POLICY`, or delivery-static's rule for a missing policy (`allow` in a production process, else `disallow`). */
export type RobotsPolicySource = 'config' | 'env' | 'default'

export interface AdminRobotsPolicy { policy: 'allow' | 'disallow', source: RobotsPolicySource }

export interface AdminSchemaLocales { all: string[]; primary: string; prefixPrimary: boolean }

export interface AdminSchema {
  locales: AdminSchemaLocales
  /** The slug whose page is the site root; the admin shows it as an empty slug field. Absent means `"home"`. */
  homeSlug?: string
  collections: AdminCollection[]
  features: Feature[]
  /** Pipelines outside any collection verb that the caller can reach and is not denied, by pipeline name; includes the consumer's own pipelines. */
  capabilities: Record<string, Capability>
  /** The most paths (documents × locales) one save may move, `site-default`'s `maxCascade`; absent without routed collections. */
  maxCascade?: number
  /** The site composes the media trash, whether or not the caller may reach its pipelines; a delete in the admin then moves media to the trash and never deletes for good. */
  mediaTrash?: boolean
  /** delivery-static writes llms-full.txt (`llms.full`); absent otherwise. */
  llmsFull?: boolean
  /** delivery-static writes robots.txt (`robots` is not `false`); absent otherwise. */
  robots?: boolean
  /** The policy robots.txt carries and where it comes from; absent when `robots` is. */
  robotsPolicy?: AdminRobotsPolicy
  /** delivery-static writes sitemap.xml (a `siteUrl`, and `sitemap` is not `false`); absent otherwise. */
  sitemap?: boolean
}
