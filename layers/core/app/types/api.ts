import type { Correction, Corrections } from '@michaelthielemann/kestrel-contracts/helpers/corrections'
import type { RestoreOmission } from '@michaelthielemann/kestrel-contracts/helpers/trash-restore'
import type { ApplyResult, Migrations } from '@michaelthielemann/kestrel-contracts/migrations'
import type { Document as PersistedDocument } from '@michaelthielemann/kestrel-contracts/persistence2'
import type { Ok } from '@michaelthielemann/kestrel/result'
import type {
  RestoreReport,
  RevisionAuthor,
  RevisionKind,
  RevisionPage as WholeRevisionPage,
  RevisionSummary as WholeRevisionSummary,
} from '@michaelthielemann/kestrel-contracts/revisions'
import type { Feature } from '#kestrel/pipelines'
import type { components, operations } from './openapi.generated'
import type { AdminCollection, Capability } from './kestrel'

export type { Correction, Corrections }
export type { RestoreReport, RevisionAuthor, RevisionKind }

/** A version of an entry. `bytes` is missing for an account that does not see every field of the entry. */
export interface RevisionSummary extends Omit<WholeRevisionSummary, 'bytes'> {
  bytes?: number
}

/** A version with its saved fields, `null` where none were kept. */
export interface Revision extends RevisionSummary {
  snapshot: Record<string, unknown> | null
}

export interface RevisionPage extends Omit<WholeRevisionPage, 'items'> {
  items: RevisionSummary[]
}

type ResponseOf<
  Operation extends keyof operations,
  Status extends keyof operations[Operation]['responses'],
> = operations[Operation]['responses'][Status] extends { content: { 'application/json': infer Body } } ? Body : never

type Schemas = components['schemas']

type MemberOf<Union, Key extends string> = Union extends unknown
  ? Key extends keyof Union
    ? Pick<Union, Key>
    : never
  : never

/** The documented answer of an operation to a caller whose roles keep every field. */
export type FullOf<Operation extends keyof Schemas & keyof operations> = Schemas[Operation]

/** The operations that document an answer for a caller without a session: those ending with `authz.fields`. */
export type AnonymousOperation = {
  [Operation in keyof operations & string]: `${Operation}.anonymous` extends keyof Schemas ? Operation : never
}[keyof operations & string]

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
  /** The collection and locale of each published document below that would lose its path, for reason `publishedBelowLosePath`. */
  affected?: { type: string; locale: string }[]
  /** How many pages below the saved one are concerned, for the page tree reasons. */
  count?: number
  /** The most characters the value may have, for one that has more. */
  limit?: number
  /** The most levels the page tree may have, for reason `tooDeep`. */
  maxDepth?: number
  /** The mounted collection, for reason `homeHoldsMount`. */
  collection?: string
  /** How many paths the save would move and how many it may, for reason `cascadeTooLarge`. */
  cost?: number
  maxCascade?: number
}

/** A reference a write refused: the field that holds it and the target; a media file of a type its field does not accept also carries where it sits in the value (`path`), its `contentType` and the media types the field `accept`s. */
export interface ApiRefProblem {
  field: string
  to: string
  id: string
  path?: (string | number)[]
  contentType?: string
  accept?: string[]
}

export interface ApiSchemaProblem {
  path: string
  message: string
}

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

/** An upload of a transfer file that was opened and not staged yet, as `ApiErrorDetails.uploads` lists it. */
export interface OpenTransferUpload {
  id: string
  size: number
  received: number
  createdAt: number
  expiresAt: number
}

export interface ApiErrorDetails {
  fields?: ApiFieldError[]
  conflicts?: ApiPathConflict[]
  refs?: ApiRefProblem[]
  problems?: ApiSchemaProblem[]
  /** How many problems the check found, where `problems` lists only the first of them; `problemsTotalIsAtLeast` where the check stopped counting. */
  problemsTotal?: number
  problemsTotalIsAtLeast?: boolean
  /** The properties a closed schema refused, beside `problems`: `path` is the object that carries the property. */
  unknownProperties?: Array<{ path: string; property: string }>
  referrers?: ReferenceTo[]
  referenced?: string[]
  /** The subpages that block the removal of a page. */
  children?: Array<{ type: string; id: string }>
  /** The collections assigned to a page, which block its removal. */
  mounted?: string[]
  /** The query parameter with which the refused delete can agree to break something, beside `reason: "referenced"` and `"addressesLost"`; `total` counts the entries. */
  consent?: string
  /** How many of the referring entries the account may not read. */
  hidden?: number
  retryAfterSeconds?: number
  /** How far the server is with what it has to finish first, beside `reason: "reference-index-building"`. */
  done?: number
  total?: number
  /** The first of the stored parts a write refused with `reason: "undeclared"` would delete, each by its JSON Pointer; `total` counts all. */
  places?: Array<{ path: string; kind?: 'type' | 'member' | 'value'; name?: string; cause?: string }>
  /** Hidden blocks that visitors would see after a write refused with `reason: "undeclared"`. */
  unhidden?: number
  /** The ids of the migrations not applied, beside `reason: "reference-index-migration-pending"`. */
  migrations?: readonly string[]
  /** The part of the server's memory for request bodies that had no room, beside `reason: "body-budget"`. */
  pot?: 'files' | 'json'
  /** The size of the snapshot a restore found missing: the version was too large to store. */
  bytes?: number
  /** The roles a refusal names: beside `reason: "role-beyond-rights"` those with rights the caller does not have, beside `LAST_GRANTOR` those no active account could give afterwards. */
  roles?: string[]
  /** The role names a save carried that are not among the roles the backend is configured with. */
  unknown?: string[]
  /** The newer generation a refused snapshot would take the place of (`NEWER_GENERATION`), with when it last changed and where it comes from. */
  generation?: string
  at?: number
  origin?: string
  /** The rejected rule of a redirects save: the 1-based position in the list, the field, a stable reason and the offending path. */
  row?: number
  field?: string
  reason?: string
  /** The stored files a reconcile could not delete. */
  keys?: string[]
  /** The ids a purge that deleted nothing did not delete, and those it skipped. */
  failed?: { id: string; message: string; reason?: string }[]
  skipped?: { id: string; reason: string; total?: number }[]
  /** The stored files a stopped reconcile delete did not try. */
  untried?: number
  /** The member of a transfer file a refusal names, and the line in it. */
  member?: string
  line?: number
  /** The setting whose limit refused a transfer, beside `reason: "limit"`; the most characters of the value in `field`, beside `reason: "too-long"`. */
  limit?: string | number
  /** The name the file would have been stored under, beside `reason: "name-taken"`; `shortened` when a part of the name that was sent is not in it. */
  filename?: string
  shortened?: boolean
  /** The open uploads of the account, beside `reason: "too-many-uploads"`. */
  uploads?: OpenTransferUpload[]
  /** The phase of the transfer job that does not allow the request, beside `reason: "phase"`. */
  phase?: string
  /** What blocks a workflow transition, beside `reason: "blocked"`. */
  code?: string
  /** What the block says about itself, such as the language whose required fields are empty. */
  details?: Record<string, unknown>
  path?: string
  /** The language of the text at `path` that is not read, beside `reason: "markup-too-deep"`, `"frames-too-complex"` and `"formatting-too-complex"`. */
  locale?: string
  /** The parts of an entry of the trash that cannot come back; `reason` is that of the first. */
  omit?: RestoreOmission[]
  /** The state an entry of the trash comes back in instead of its live one, beside `reason: "confirm"`. */
  written?: string
  /** The id of the document that holds the public path a restore from the trash found taken. */
  holderId?: string
  /** The id of the document in the way of a restore from the trash: with `reason: "unique"` the one that has the same value. */
  existingId?: string
  /** The pipeline whose atomic group ran out of time, beside `reason: "scope-timeout"`. */
  pipeline?: string
  /** The stored `updatedAt` of a write refused as stale; `null` for a single type that was never stored. */
  updatedAt?: number | null
  /** The working copy as stored now, beside `reason: "stale"` of a save or an apply that found the copy changed meanwhile. */
  copy?: unknown
  /** Set beside `reason: "stale"` of an apply when the page differs from the one the copy is based on; `base` is the snapshot of that base, `null` when its revision no longer exists. */
  pageChanged?: boolean
  base?: Record<string, unknown> | null
  /** The dimensions of an image refused with `reason: 'too-many-pixels'`, and the most pixels (width times height) an upload may have. */
  width?: number
  height?: number
  maxPixels?: number
  /** The media type of an image refused with `reason: 'metadata-format'`, as its bytes sniff. */
  format?: string
}

/** What `redirects-default` gives as the reason of a rejected or skipped redirect rule. */
export type RedirectRuleReason = ResponseOf<'publishAllPages', 200>['redirects']['skippedRules'][number]['reason']

export interface ApiErrorBody {
  error: string
  code: string
  retryable: boolean
  runId?: string
  step?: string
  details?: ApiErrorDetails
}

/** The claims of an identity from the shipped authn modules: `authn-multi` sets `username` and `roles`, `authn-single` only `roles` (its `id` is the username). The authn contract leaves claims open; another authn module may set others. */
export interface IdentityClaims {
  roles: string[]
  username?: string
}

/** The signed-in caller as `GET /auth/me` answers it, with the claims the authn modules set. */
export type Identity = Omit<ResponseOf<'me', 200>, 'claims'> & { claims: IdentityClaims }

export type LoginResponse = Omit<ResponseOf<'login', 200>, 'identity'> & { identity: Identity }

/** One live session of the caller as `GET /me/sessions` lists it. */
export type OwnSession = ResponseOf<'listOwnSessions', 200>[number]

export type User = ResponseOf<'getUser', 200>

export type UserDeleteResponse = ResponseOf<'deleteUser', 200>
export type UserReassignTarget = NonNullable<UserDeleteResponse['reassignTo']>

export interface ListPage<T> {
  items: T[]
  total: number
}

/** A stored document as a caller without a session receives it: no timestamps. */
export interface PublicDocument extends PersistedDocument {
  _locales?: Record<string, string>

  _translations?: Record<string, boolean>
}

export interface Document extends PublicDocument {
  createdAt: number
  updatedAt: number
  /** The empty required fields of a restored entry that stood live, one group per language. */
  _incomplete?: { gaps: { locale?: string; paths: string[]; total: number }[] }
  /** The other languages of a restored entry that still lie in the trash, each under the id of its row there. */
  _translationsInTrash?: { id: string; locale: string; expiresAt: number }[]
  /** What a restored entry refers to and is gone; `inTrash` is said of files. */
  _missingReferences?: { references: { field: string; to: string; id: string; inTrash?: boolean }[]; total: number }
}

/** Where each locale of a record stands against the primary language, as `translationState` answers it. */
export interface TranslationState {
  id: string
  /** The primary language. */
  source: string
  /** When the localized content of the primary language last changed; `null` if never recorded. */
  sourceChangedAt: number | null
  locales: Record<
    string,
    { translated: boolean; stored: boolean; changedAt: number | null; basedOn: number | null; stale: boolean }
  >
}

export type PageStatus = 'draft' | 'finished' | 'published'

/** The texts of a page for search engines; an emptied one is `null`. */
export interface PageSeo {
  title?: string | null
  description?: string | null
  noindex?: boolean | null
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

type MatchesAnonymousPage<T> = [Exclude<NamedKeys<T>, keyof AnonymousPage>] extends [never]
  ? [Extract<'createdAt' | 'updatedAt', keyof AnonymousPage>] extends [never]
    ? T
    : never
  : never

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
export interface RouteHint {
  route: { type: string }
}

export type SiteResponse = PageDocument | { redirect: RedirectHit } | RouteHint

/** What the public layer keeps of a `/site/*` answer: a public page, a redirect hit or a route hint. */
export type PublicSiteResponse = PublicPageDocument | { redirect: RedirectHit } | RouteHint

export interface RedirectRule {
  from: string
  to: string
  status?: string
}

/** The redirects single; `rules` has this shape with the layer's default `redirects.rules` schema, which every write is validated against. A project that replaces that schema owns the shape of its rules. */
export type RedirectsDocument = Omit<FullOf<'getRedirects'>, 'rules'> & { rules?: RedirectRule[] | null }

/** A rule of `redirects.json`; `maxAge` are the seconds a browser may keep the redirect of a moved page, a rule of an editor has none. */
export interface PublicRedirectRule {
  from: string
  pattern: string
  target: string
  status: number
  maxAge?: number
}

/** The settings single as a caller with every field receives it, plus the fields a project adds to its own settings model. */
export type SettingsDocument = FullOf<'getSettings'> & { [field: string]: unknown }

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

/** The answer of a replaced file: the item, and in `framingRefit` the ratio keys of the crops the new picture narrowed or removed. */
export type ReplacedMediaItem = MediaItem & MemberOf<ResponseOf<'replaceMedia', 200>, 'framingRefit'>

export type MediaFolder = ResponseOf<'listMediaFolders', 200>[number]

export type MediaFolderRenameResponse = ResponseOf<'renameMediaFolder', 200>

export type MediaFolderDeleteResponse = ResponseOf<'deleteMediaFolder', 200>

/** One page of `GET /media/trash`: trashed items with no public path, newest first. */
export type MediaTrashPage = FullOf<'listMediaTrash'>

export type MediaTrashItem = MediaTrashPage['items'][number]

/** The answer of `POST /media/trash`: per id moved, already trashed (`unchanged`) or skipped with a reason. */
export type MediaTrashResponse = ResponseOf<'trashMedia', 200>

export type MediaTrashFolderResponse = ResponseOf<'trashMediaFolder', 200>

/** The answer of `POST /media/trash/restore`, including the items that came back under a new display name. */
export type MediaRestoreResponse = ResponseOf<'restoreMedia', 200>

/** The answer of `POST /media/trash/purge` and `POST /media/trash/empty`; a referenced item is skipped with reason `referenced`. */
export type MediaPurgeResponse = ResponseOf<'purgeMedia', 200>

/** One page of `GET /admin/<collection>/trash`, newest first. */
export type CollectionTrashPage = Omit<ResponseOf<'listPagesTrash', 200>, 'items'> & { items: CollectionTrashItem[] }

/** One trash entry: a deleted document, or a translation taken from a stored one; `fields` holds its plain field values. */
export type CollectionTrashItem = Omit<ResponseOf<'listPagesTrash', 200>['items'][number], 'fields'> & {
  fields: Record<string, unknown>
}

export interface ReferenceTo {
  type: string
  /** Every field of the document that holds the reference. */
  fields: string[]
  id: string
  /** The content locales under which the document holds the reference, sorted; empty when a field that is not localized holds it, so it holds in every locale. An older kestrel leaves it out. */
  locales?: string[]
}

/** One thing that keeps the server from deleting an entry. `reason` is open: `reference`, `child`, `mount`, or one of another step. */
export interface DeleteRefusal {
  reason: string
  step: string
  type: string
  /** Absent for a mount. */
  id?: string
  /** The mounted collection, for a mount. */
  collection?: string
  /** The query parameter with which a delete agrees to what the reason breaks (`breakReferences`, `breakAddresses`); absent for a reason nothing overrides. */
  consent?: string
  /** For `cascadeTooLarge`: how many addresses the delete moves or takes, and how many one step may. */
  cost?: number
  maxCascade?: number
}

/** One thing that keeps the server from removing a translation; `reason` is the `details.reason` the removal answers with. */
export interface TranslationRefusal {
  reason: string
  step: string
  type: string
  /** The language the reason is about: the one that loses something. */
  locale: string
  id?: string
  /** For pages that would lose their address: how many, and the first of them. */
  count?: number
  ids?: string[]
}

/** What removing one translation would be refused for; an empty list means nothing. */
export interface TranslationAnswer {
  locale: string
  refusals: TranslationRefusal[]
}

/** The answer of a referrers route. `refusals` is absent when the route does not speak for a delete: unknown, not allowed. */
export interface ReferrersAnswer {
  referrers: ReferenceTo[]
  refusals?: DeleteRefusal[]
  /** Only when `?locale=` was sent; absent means unknown, not allowed. */
  translation?: TranslationAnswer
  /** How many entries refer to it, those the account may not read included. */
  total?: number
  /** How many of them the account may not read; `referrers` leaves them out. */
  hidden?: number
  /** How many entries lose their address with it. */
  losingAddress?: number
}

/** The answer of a referrers route for several ids, both keyed by id. */
export interface ReferrersManyAnswer {
  referrers: Record<string, ReferenceTo[] | undefined>
  refusals?: Record<string, DeleteRefusal[] | undefined>
  total?: Record<string, number | undefined>
  hidden?: Record<string, number | undefined>
  losingAddress?: Record<string, number | undefined>
}

export type BrokenReference = ResponseOf<'brokenReferences', 200>[number]

export type BrokenLink = ResponseOf<'brokenLinks', 200>[number]

export type RebuildReport = ResponseOf<'rebuildReferences', 200>

export type PathPreview = ResponseOf<'previewPagePath', 200>

/** The code behind the `reason` text of a path preview: `taken`, `reserved`, `locale`, `parentWithoutSlug` or `parentMissing`, with the values it carries. */
export type PathReasonDetail = NonNullable<PathPreview['reasonDetail']>

export type PathsRebuildReport = ResponseOf<'rebuildPaths', 200>

export type AutoRedirect = ResponseOf<'listAutoRedirects', 200>[number]

export type PageTreeNode = ResponseOf<'pageTree', 200>[number]

export type PublishStatusEntry = ResponseOf<'pagePublishStatus', 200>[number]

export type DeliveryState = PublishStatusEntry['state']

export type DeliveryEntry = Omit<PublishStatusEntry, 'updatedAt' | 'sourceUpdatedAt'>

export type EventRelayStatus = FullOf<'createPage'>['_events']

export type EventDeliveryStatus = ResponseOf<'eventsDeliveryStatus', 200>

export interface RevisionDetail extends Revision {
  restore?: RestoreReport
}

export type RevisionRestoreResponse = Document & { restore?: RestoreReport; _events?: EventRelayStatus }

/** What "Re-render all pages" answers: how many page outputs it marked for a re-render in the background. */
export type PublishAllReport = ResponseOf<'publishAllPages', 200>

/** The static delivery's re-render backlog: `stale` outputs wait, `failed` gave up after every attempt, `unknown` were rendered before their dependencies were recorded. */
export type StaleStatus = ResponseOf<'pagesStaleStatus', 200>

/** The failed and withheld outputs of one content type. */
export type TypeStatus = ResponseOf<'pageTypeStatus', 200>

export type RetryStaleReport = ResponseOf<'retryStalePages', 200>

export type ReplicationStatus = ResponseOf<'replicationStatus', 200>

/** One hint of the replication's health: a stable `code` and the server's English `text`. */
export type ReplicationStatusNote = ReplicationStatus['notes'][number]

/** The replication status as an older kestrel sends it (no `note`, no `notes`, no `newerGeneration`) or a current one (`note` joins the `text` of every entry of `notes`). */
export type ReplicationStatusWithNote = Omit<ReplicationStatus, 'note' | 'notes' | 'newerGeneration'> & {
  note?: string | null
  notes?: ReplicationStatusNote[]
  newerGeneration?: ReplicationStatus['newerGeneration']
}

export type ReplicationPoint = ResponseOf<'replicationPoints', 200>[number]

export type RestorePointKind = ReplicationPoint['kind']

export type ReplicationSnapshotResult = ResponseOf<'replicationSnapshot', 200>

/** The body of a snapshot by hand; only the field kestrel reads, so that a mistyped one does not compile. */
export type ReplicationSnapshotRequest = Required<
  Pick<
    NonNullable<operations['replicationSnapshot']['requestBody']>['content']['application/json'],
    'expectedNewerGeneration'
  >
>

export type ReplicationRestoreResult = ResponseOf<'replicationRestore', 200>

export type MediaExportReport = ResponseOf<'exportMedia', 200>

export type ImagesStatus = ResponseOf<'imagesStatus', 200>

export type ImageSizeRow = ImagesStatus['sizes'][number]

export type ImagesJob = NonNullable<ImagesStatus['job']>

/** One entry of `ImagesStatus.failed.recent`, with `code` optional. */
export type ImagesFailedVariant = Omit<ImagesStatus['failed']['recent'][number], 'code'> & {
  code?: ImagesStatus['failed']['recent'][number]['code']
}

export type ImagesPruneResult = ResponseOf<'pruneImages', 200>

export type ImagesRetryFailedResult = ResponseOf<'retryFailedImages', 200>

/** A transfer job of kind import as `readTransferJob` answers it; the routes that start or change a job answer the same fields. */
export type TransferJob = ResponseOf<'readTransferJob', 200>

/** A transfer job of kind export as `readTransferExport` answers it. */
export type TransferExportJob = ResponseOf<'readTransferExport', 200>

/** What `describeTransferExport` answers for an export choice: per collection, the block fields leaving hidden blocks out applies to. */
export type TransferExportDescription = ResponseOf<'describeTransferExport', 200>

export type TransferPhase = TransferJob['phase']

export type TransferMode = NonNullable<TransferJob['mode']>

export type TransferConflictMode = NonNullable<TransferJob['conflictMode']>

/** Why the server refused a transfer file or stopped a job. */
export type TransferRefusal = NonNullable<TransferJob['failure']>

export type TransferReportPage = ResponseOf<'readTransferReport', 200>

export type TransferReportItem = TransferReportPage['items'][number]

/** A line of the report a step adds for what it did not take from the file. */
export type TransferNote = TransferReportItem['notes'][number]

/** What the check found an import with `conflictMode: "overwrite"` does with an entry; `null` before the check pass. */
export type TransferOverwritePlan = NonNullable<TransferReportItem['overwrite']>

/** How many entries an overwrite replaces under each choice of `includeBroken` and `removeHiddenBlocks`. */
export type TransferOverwriteCounts = NonNullable<TransferJob['overwrite']>['total']

/** The caller's jobs of actions on many entries, newest first, as `listBulkJobs` answers them. */
export type BulkJobPage = ResponseOf<'listBulkJobs', 200>

/** One of these jobs: its counts and its state, an open list. */
export type BulkJob = BulkJobPage['items'][number]

/** A job with one page of its failed entries and one of those without an outcome, as `readBulkJob` answers it. */
export type BulkJobDetail = ResponseOf<'readBulkJob', 200>

/** A failed entry of a job, with what the action on this entry alone would have answered. */
export type BulkJobFailure = BulkJobDetail['failures']['items'][number]

/** The jobs of one kind that have not ended yet, oldest first, as `readRunningTransferJobs` and `readRunningTransferExports` answer them. */
export type TransferRunning = ResponseOf<'readRunningTransferJobs', 200>

export type TransferRunningJob = TransferRunning['items'][number]

export type MediaReconcileReport = ResponseOf<'reconcileMediaReport', 200>

/** One page of the walk that removes image metadata from stored originals. */
export type MediaStripPage = ResponseOf<'stripStoredMedia', 200>

export type MediaRepairPublicReport = ResponseOf<'repairPublicMedia', 200>

export type MediaPublicSync = MediaRepairPublicReport['_publicMedia']

export type {
  LedgerEntry as MigrationLedgerEntry,
  PendingMigration,
} from '@michaelthielemann/kestrel-contracts/migrations'
export type MigrationsListResult = Returns<Migrations['list']>
export type MigrationsDryRunResult = Extract<ApplyResult, { dry: true }>
export type MigrationsDryRunChange = MigrationsDryRunResult['changes'][number]
export type MigrationsApplyResult = Exclude<ApplyResult, { dry: true }>

export type JsonSchema = Record<string, unknown>

export type InsightsVariableType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'array'
  | 'object'
  | 'record'
  | 'enum'
  | 'union'
  | 'literal'
  | 'function'
  | 'unknown'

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

export type InsightsModule = Omit<InsightsManifestBody['modules'][number], 'config'> & {
  config: { schema: JsonSchema; variables: InsightsConfigVariable[] }
}

export type InsightsStep = InsightsManifestBody['steps'][number]

export type InsightsStepDescription = InsightsStep['description']

export type InsightsPipelineStep = InsightsManifestBody['pipelines'][number]['steps'][number]

export interface InsightsPipeline {
  name: string
  steps: InsightsPipelineStep[]
}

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
export type InsightsGroupStats = InsightsStatsBody['groups'][number]

export type InsightsRecentFailure = InsightsStatsBody['recentFailures'][number]

export type InsightsStats = InsightsStatsBody

/** How loaded the process is and was: memory, CPU, event loop and the calls of the modules that report their use, as samples of about a minute. */
export type InsightsLoad = ResponseOf<'insightsLoad', 200>
/** One sample: `at` is its end and `ms` how long it measured; shares are fractions, 0.5 is half. */
export type InsightsLoadSample = InsightsLoad['recent'][number]

/** The second-factor state of every user with a stored factor, by user id: `pending` is a factor set up or reset and not confirmed yet; a user missing from the answer has none. */
export type SecondFactorStates = ResponseOf<'secondFactorStates', 200>
export type SecondFactorState = SecondFactorStates[string]

export type EventsQueueStatus = ResponseOf<'eventsQueueStatus', 200>

export type DeadEventsResponse = ResponseOf<'eventsDead', 200>
export type DeadEvent = DeadEventsResponse['items'][number]
export type EventsRetryResult = ResponseOf<'eventsRetryOne', 200>
export type EventsRetryAllResult = ResponseOf<'eventsRetryDead', 200>
export type EventsAbandonResult = ResponseOf<'eventsAbandon', 200>

/** Where the effective robots.txt policy comes from: the project's configuration, `KESTREL_ROBOTS_POLICY`, or delivery-static's rule for a missing policy (`allow` in a production process, else `disallow`). */
export type RobotsPolicySource = 'config' | 'env' | 'default'

export interface AdminRobotsPolicy {
  policy: 'allow' | 'disallow'
  source: RobotsPolicySource
}

export interface AdminSchemaLocales {
  all: string[]
  primary: string
  prefixPrimary: boolean
}

export interface AdminSchema {
  locales: AdminSchemaLocales
  collections: AdminCollection[]
  features: Feature[]
  /** Pipelines outside any collection verb that the caller can reach and is not denied, by pipeline name; includes the consumer's own pipelines. */
  capabilities: Record<string, Capability>
  /** The most paths (documents × locales) one save may move, `site-default`'s `maxCascade`; absent without routed collections. */
  maxCascade?: number
  /** The most entries one job on many entries may have, `bulk-default`'s `maxEntries`; absent without the `bulk` feature. */
  bulkMaxEntries?: number
  /** How many of the newest versions the server keeps of an entry in each language, `revisions-default`'s `keep`; live and named versions stay beyond it. Absent without the `revisions` feature. */
  revisionsKept?: number
  /** The days a deleted entry (`entries`) and a deleted file (`files`) stay in the trash before the nightly run deletes them for good; a part is absent without that trash. */
  trashRetention?: { entries?: number; files?: number }
  /** The site composes the media trash, whether or not the caller may reach its pipelines; a delete in the admin then moves media to the trash and never deletes for good. */
  mediaTrash?: boolean
  /** The route that starts each action on many files as a job the server runs: `move` (`{ folder }` in `body`) and `delete`, which deletes for good, from the trash where the site has one. An action the caller may not start is left out; absent without the `bulk` feature. */
  mediaBulk?: Record<string, Capability>
  /** Whether lists and the overview show who is editing an entry. */
  presenceInLists?: boolean
  /** The served `updateMedia` names `textOrigin` in its input; the admin sends the origin of a text only then, since an earlier server answers a request that carries one with `400`. */
  mediaTextOrigin?: boolean
  /** The members of a media item the caller sees whole and may change, when a field grant keeps the caller to some; absent when that is every one. */
  mediaFields?: string[]
  /** The members of an account the caller sees whole and may change, when a field grant keeps the caller to some; absent when that is every one. */
  userFields?: string[]
  /** Static delivery goes on showing a moved page at its old address until the page is delivered at the new one: nothing writes redirects.json, or `redirects-default` waits for the delivery (`waitForDelivery`). Absent when a move redirects the old address at once; the admin then does not say where the previous version stays. */
  keepsPreviousAddress?: boolean
  /** delivery-static writes llms-full.txt (`llms.full`); absent otherwise. */
  llmsFull?: boolean
  /** delivery-static writes the search index files (`search.enabled`); absent otherwise. */
  search?: boolean
  /** delivery-static writes data files (`data.collections`); absent otherwise. */
  data?: boolean
  /** delivery-static writes robots.txt (`robots` is not `false`); absent otherwise. */
  robots?: boolean
  /** The policy robots.txt carries and where it comes from; absent when `robots` is. */
  robotsPolicy?: AdminRobotsPolicy
  /** delivery-static writes sitemap.xml (a `siteUrl`, and `sitemap` is not `false`); absent otherwise. */
  sitemap?: boolean
  /** The reports that leave out the rows of collections the caller may not report on; absent when each report lists every collection. */
  reports?: AdminReports
}

/** `true` for a report whose module keeps only the rows of collections the caller holds its `reportVerb` on, and the caller lacks it on at least one collection. */
export interface AdminReports {
  links?: true
  references?: true
}

export type RedirectsMatchAnswer = ResponseOf<'matchRedirects', 200>
