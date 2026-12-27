import { resolve } from 'node:path'
import { effectiveModuleConfig } from '@michaelthielemann/kestrel'
import { isRecord, isWritten, parsedConfigOf, valueOf } from './module-config'
import {
  definePipeline as defineRawPipeline,
  isAtomicGroup,
  pipelineSteps,
} from '@michaelthielemann/kestrel/definePipeline'
import type { PipelineDefinition } from '@michaelthielemann/kestrel/definePipeline'
import type { TriggerConfig } from '@michaelthielemann/kestrel/defineConfig'
import type { PresetStep } from '../module-registry'
import type { Workflow } from '../app/types/kestrel'
import { customFieldTypes, htmlFieldsOf } from '../field-types'
import type { FieldTypes } from '../field-types'
import {
  appendRelay,
  applyFeaturePatches,
  emitEntryIndex,
  foldTrailingEmit,
  groupSignatureOf,
  mergePipelines,
  placeIndexStepsLast,
} from './compose'
import type { GroupSignature, Patch, PresetEntry } from './compose'
import { basePipelines } from './base'
import { withSinglesFallingBack } from './single-fallback'
import { anonymousHolds, appendFieldCut, fieldCutSteps } from './field-grants'
import { withFieldGrantsKept } from './kept-fields'
import type { PresetContext } from './base'
import { LAYER_ROUTES } from '../fixed-routes'
import { canonicalTriggers } from './triggers'
import { linkOverrideFields } from './link-fields'
import { conditionPatternProblems, requiredConditionFields } from './condition-patterns'
import { collectHostWarning, collectedHostWarnings } from '../config/host-warnings'
import { validateLiveWhen, validatePixelLimits, validateReplicaSiteId, validateReportVerb } from './derived-consistency'
import { mediaAcceptOverrideFindings } from './media-accept-overrides'
import { relationSettingFindings } from './relation-settings'
import { unindexedReferenceWarnings } from './unindexed-references'
import { boundConflictProblems } from './bound-conflicts'
import { collectionVerbs, isRoutedCollection } from './capabilities'
import { parentFieldOf, PATH_PIPELINES, routedCollections, routeOptions, SITE_DEFAULT_MODULE } from './paths'
import { DATA_FILE_PIPELINE, routedPipelineNames, typeStatusPipeline } from './delivery-names'
import {
  collectionPipelines,
  hasLocalizedField,
  insertCollectionTriggers,
  isGenericCollection,
  pipelinesByName,
  DEFAULT_COLLECTIONS,
} from './collections'
import type { CollectionModel, CollectionPipelineName } from './collections'
import ratelimit from './features/ratelimit'
import sanitizeSvg from './features/sanitizeSvg'
import references, { withDeleteRefusals } from './features/references'
import links from './features/links'
import delivery, {
  dependentsPipelineName,
  dependentsPipelineNames,
  allRestoredPublishTriggers,
  REFRESH_DATA_PIPELINE,
  REFRESH_INDEXES_PIPELINE,
  REFRESH_LLMS_PIPELINE,
  REFRESH_SEARCH_PIPELINE,
  REPUBLISH_OUTPUT_PIPELINE,
  searchConfigured,
} from './features/delivery'
import { INDEX_EXPORT_DELAYS } from './index-delays'
import { dataConfigured } from './collection-data'
import { checkCollectionData } from './collection-data-check'
import { checkExportPaths } from './export-paths-check'
import { checkPageFallback } from './page-fallback'
import { prefixOverlaps, unprotectedPrefixes } from './private-prefixes'
import type { CollectionData } from '../collection-data/index'
import redirects, { REDIRECTS_REQUEUE_PIPELINE } from './features/redirects'
import images from './features/images'
import replication from './features/replication'
import migrations from './features/migrations'
import insights from './features/insights'
import audit, {
  AUDIT_CHANGE_PIPELINES,
  AUDIT_MODULE,
  AUDIT_PRUNE_PIPELINE,
  AUDIT_RETENTION_KEY,
} from './features/audit'
import eventsQueue from './features/eventsQueue'
import workflow from './features/workflow'
import revisions, { revisionPipelineNames } from './features/revisions'
import { workingCopiesOf, workingCopyFindings, workingCopyPipelineNames } from './features/workingCopies'
import trash, { contentTrashConfigured, trashPipelineNames, trashedCollections } from './features/trash'
import mfa from './features/mfa'
import presence, { PRESENCE_MODULE, presencePeekAllowed, presencePipelineNames } from './features/presence'
import inbox, { INBOX_MODULE, inboxTypes } from './features/inbox'
import transfer from './features/transfer'
import { checkTransfer, transferPipelines } from './transfer'
import bulk from './features/bulk'
import { bulkActions, bulkPipelines, checkBulk } from './bulk'
import { checkDerivedNames } from './derived-names'
import { REFERENCES_MODULE, requiredReferenceSchemaKeys, schemasOf, unmarkedMountPages } from './reference-schemas'
import { dateRangeSchemaMismatches } from './date-range-schemas'
import { unjudgedWrites, withLiveWritesJudged } from './live-writes'
import { migrationLiveWhen } from './migration-live-when'
import { requiredNotJudged } from './required-schemas'
import { fieldBoundSchemaMismatches, referenceAcceptMismatches } from './field-bound-schemas'
import { fieldBoundSchemas } from '../field-bounds'
import { hiddenBlockFindings, withHiddenBlocksOmitted } from './hidden-blocks'
import { undeclaredContentFindings, withUndeclaredDropped } from './undeclared-content'
import { IDLE_SESSION_MODULE, IDLE_TIMEOUT_KEY, SESSION_TIMES_PIPELINE, idleSessionEnabled } from './idle-session'
import { mediaStripEnabled } from './media-strip'
import { mediaReplaceEnabled, validateReplaceEtagGrant, validateReplaceVariantLane } from './media-replace'
import { MEDIA_TRASH_MODULE, MEDIA_TRASH_PIPELINES, MEDIA_TRASH_RETENTION_KEY, mediaTrashEnabled } from './media-trash'
import {
  WORKFLOW_MODULE,
  deliveryLiveFindings,
  resolveWorkflowDefinitions,
  unheldPermissions,
  workflowConsistencyFindings,
  workflowLiveValues,
  workflowPipelineNames,
  workflowProblems,
} from './workflow'
import type { WorkflowDefinitions } from './workflow'
import type { WorkflowUi } from '../collections-ui/workflow'
import {
  guardedWriteTarget,
  guardedWriteTargets,
  precedingExpect,
  PRECONDITION_REQUIRED,
  servedPipelines as servedBy,
  unguardedWrites,
  withPreconditions,
} from './precondition'
import { textOf } from '../text-of'

export type { CollectionModel } from './collections'

/**
 * A part of the preset a project switches on in `features`. `ratelimit` is part of every preset, whether it is listed
 * or not, and needs module `@michaelthielemann/kestrel-ratelimit-memory`.
 */
export type Feature =
  | 'ratelimit'
  | 'sanitizeSvg'
  | 'references'
  | 'links'
  | 'delivery'
  | 'redirects'
  | 'images'
  | 'replication'
  | 'migrations'
  | 'audit'
  | 'insights'
  | 'eventsQueue'
  | 'workflow'
  | 'revisions'
  | 'mfa'
  | 'presence'
  | 'inbox'
  | 'transfer'
  | 'trash'
  | 'bulk'

export interface FeatureModule {
  modules: string[]
  pipelines: Record<string, PresetEntry<PresetStep>[]>
  patches: readonly Patch<Feature, PresetStep>[]
  triggers?: readonly TriggerConfig[]
  derive?: (pipelines: Record<string, readonly PresetEntry[]>) => Record<string, PresetEntry[]>
}

/** The pipelines a signed-in account without a configured role may run: reading its own identity and signing out. */
export const ROLELESS_PIPELINES: ReadonlySet<string> = new Set(['me', 'logout'])

/** Puts `authz.requireRole` right after `authn.requireUser`, unless it already follows it. */
export function withRoleRequired(entries: readonly PresetEntry[]): PresetEntry[] {
  const at = entries.findIndex((entry) => entry === 'authn.requireUser')
  if (at === -1 || entries[at + 1] === 'authz.requireRole') return [...entries]
  return [...entries.slice(0, at + 1), 'authz.requireRole', ...entries.slice(at + 1)]
}

export const staticPipelineNames = [
  'login',
  'logout',
  'me',
  'sessionTimes',
  'changePassword',
  'confirmPassword',
  'listOwnSessions',
  'endOwnSession',
  'endOtherSessions',
  'adminSchemaModel',
  'listUsers',
  'listAssignableRoles',
  'createUser',
  'getUser',
  'updateUser',
  'deleteUser',
  'setPassword',
  'deactivateUser',
  'activateUser',
  'cleanupSessions',
  'getSettings',
  'getAnySettings',
  'setSettings',
  'listPages',
  'listAllPages',
  'readPage',
  'readAnyPage',
  'resolvePage',
  'createPage',
  'updatePage',
  'deletePage',
  'uploadMedia',
  'exportMedia',
  'listMediaFolders',
  'createMediaFolder',
  'renameMediaFolder',
  'deleteMediaFolder',
  'listMedia',
  'getMedia',
  'downloadMedia',
  'updateMedia',
  'deleteMedia',
  'reconcileMedia',
  'reconcileMediaReport',
  'reconcileMediaDelete',
  'stripStoredMedia',
  'serveMediaFile',
  'repairPublicMedia',
  'syncPublicMedia',
  'trashMedia',
  'trashMediaFolder',
  'restoreMedia',
  'listMediaTrash',
  'purgeMedia',
  'purgeMediaItem',
  'emptyMediaTrash',
  'purgeExpiredMedia',
  'replaceMedia',
  'eventsDeliveryStatus',
  'probeDetails',
  'sweepRateLimits',
  'brokenReferences',
  'pageReferrers',
  'pageReferrersMany',
  'mediaReferrers',
  'mediaReferrersMany',
  'rebuildReferences',
  'scanReferences',
  'referencesReportScope',
  'brokenLinks',
  'rebuildLinks',
  'checkLinks',
  'linksReportScope',
  'publishPage',
  'unpublishPage',
  'pagePublishStatus',
  'publishAllPages',
  'pageDependents',
  'settingsDependents',
  'mediaDependents',
  'republishOutput',
  'refreshIndexes',
  'refreshLlms',
  'refreshSearch',
  'refreshData',
  'resumeStalePages',
  'deliveryBuildCheck',
  'retryStalePages',
  'rerenderPage',
  'pagesStaleStatus',
  'serveSitemapXml',
  'serveRobotsTxt',
  'serveLlmsTxt',
  'serveLlmsFullTxt',
  'serveSearchIndex',
  'serveData',
  'getRedirects',
  'setRedirects',
  'renderRedirects',
  'matchRedirects',
  'requeueRedirectCoverage',
  'serveImageVariant',
  'registerImageSizes',
  'registerImageSizesBoot',
  'listImageSizes',
  'syncImages',
  'pruneImages',
  'retryFailedImages',
  'imagesStatus',
  'planImageVariants',
  'generateImageVariants',
  'refreshImageVariants',
  'resumeImages',
  'setMediaFraming',
  'replicate',
  'replicationStatus',
  'replicationPoints',
  'replicationSnapshot',
  'replicationRestore',
  'listMigrations',
  'applyMigrations',
  'auditAuth',
  'auditUsers',
  'auditUserRepairs',
  'anonymizeAuditUser',
  'setupSecondFactor',
  'secondFactorUsers',
  'secondFactorStates',
  'resetSecondFactor',
  'forgetSecondFactor',
  'retryAnonymizeAuditUser',
  'pruneAudit',
  'auditContentDeletions',
  'auditMediaDeletions',
  'auditSettings',
  'auditRedirects',
  'auditRestore',
  'auditMigrations',
  'insightsManifest',
  'insightsStats',
  'insightsLoad',
  'eventsQueueStatus',
  'eventsDead',
  'eventsRetryDead',
  'eventsRetryOne',
  'eventsRunning',
  'eventsAbandon',
  'purgeEvents',
  'pageRevisions',
  'pageRevision',
  'labelPageRevision',
  'restorePageRevision',
  'pruneRevisions',
  'listPagesTrash',
  'restorePageFromTrash',
  'purgePagesTrash',
  'emptyPagesTrash',
  'purgeExpiredTrash',
  'anonymizeTrashActor',
  'emitDueTransitions',
  'reassignWorkflowActor',
  'retryReassignWorkflowActor',
  'touchPagePresence',
  'leavePagePresence',
  'touchSettingsPresence',
  'leaveSettingsPresence',
  'touchRedirectsPresence',
  'leaveRedirectsPresence',
  'peekPagePresence',
  'peekSettingsPresence',
  'peekRedirectsPresence',
  'reassignRevisionAuthor',
  'retryReassignRevisionAuthor',
  'previewPagePath',
  'pageTree',
  'rebuildPaths',
  'resumePaths',
  'rebuildPathsAfterMigrations',
  'rebuildIndexesAfterMigrations',
  'pathsMovedRedirects',
  'refreshRedirects',
  'pathsMovedDelivery',
  'listAutoRedirects',
  'removeAutoRedirect',
  'createTransferUpload',
  'uploadTransferPart',
  'stageTransfer',
  'readTransferJob',
  'readRunningTransferJobs',
  'checkTransferJob',
  'confirmTransferJob',
  'cancelTransferJob',
  'retryTransferJob',
  'readTransferReport',
  'startTransferExport',
  'describeTransferExport',
  'readTransferExport',
  'readRunningTransferExports',
  'downloadTransferExport',
  'cancelTransferExport',
  'readTransferExportReport',
  'advanceTransfers',
  'sweepTransfers',
  'auditTransfers',
  'auditFinishedTransfers',
  'inboxMessages',
  'inboxUnread',
  'markInboxRead',
  'removeInboxMessages',
  'removeUserInbox',
  'pruneInbox',
  'inboxPasswordSet',
  'inboxAccountUpdated',
  'inboxSecondFactorReset',
  'inboxTransferFinished',
  'inboxTransferFailed',
  'inboxBulkFinished',
  'listBulkJobs',
  'readBulkJob',
  'cancelBulkJob',
  'retryBulkJob',
  'removeBulkJob',
  'advanceBulkJobs',
  'removeUserBulkJobs',
  'startBulkMediaMove',
  'startBulkMediaDelete',
  'startBulkPagePublish',
  'startBulkPageUnpublish',
  'startBulkPageDelete',
  'startBulkPageRestore',
] as const

export type StaticPipelineName = (typeof staticPipelineNames)[number]

export type PresetPipelineName<C extends Record<string, CollectionModel> = Record<string, CollectionModel>> =
  StaticPipelineName | CollectionPipelineName<C>

export type CronPipelineName =
  | 'resumePaths'
  | 'refreshRedirects'
  | 'cleanupSessions'
  | 'sweepRateLimits'
  | 'scanReferences'
  | 'checkLinks'
  | 'resumeImages'
  | 'replicate'
  | 'reconcileMedia'
  | 'syncPublicMedia'
  | 'purgeExpiredMedia'
  | 'purgeExpiredTrash'
  | 'resumeStalePages'
  | 'purgeEvents'
  | 'pruneRevisions'
  | 'pruneAudit'
  | 'pruneInbox'
  | 'advanceTransfers'
  | 'sweepTransfers'
  | 'emitDueTransitions'
  | 'advanceBulkJobs'

/**
 * One insertion into a composed pipeline, given to `definePreset()` as `patches`: `steps` go `before` or `after` the
 * step named by `anchor` (an entry of an atomic group is addressed by its own name and the steps join that group),
 * or at the `start` or `end` of the list.
 */
export type PresetPatch<
  C extends Record<string, CollectionModel> = Record<string, CollectionModel>,
  S extends string = PresetStep,
> =
  | { pipeline: PresetPipelineName<C>; steps: readonly NoInfer<S>[]; at: 'before' | 'after'; anchor: NoInfer<S> }
  | { pipeline: PresetPipelineName<C>; steps: readonly NoInfer<S>[]; at: 'start' | 'end' }

export interface PresetOptions<
  C extends Record<string, CollectionModel> = Record<string, CollectionModel>,
  S extends string = PresetStep,
> {
  modules: readonly { use: string; config?: unknown; defaults?: { from: string; values: Record<string, unknown> } }[]
  features: readonly Feature[]
  collections?: C
  collectionsUi?: Record<
    string,
    {
      workflow?: Workflow
      fieldOverrides?: Record<string, { type?: string }>
      editor?: 'fields' | 'blocks'
      hiddenBlocks?: boolean
    }
  >
  fieldTypes?: FieldTypes
  /**
   * The collections published as data files, as `shared/data.ts` declares them; the same value `presetModuleConfig()` takes. The
   * preset refuses to start when a file would publish something visitors may not read through the API, unless
   * `confirmPublic` there says so, and lists what was confirmed.
   */
  data?: CollectionData
  overrides?: Partial<Record<PresetPipelineName<C>, readonly PresetEntry<NoInfer<S>>[]>>
  /**
   * Steps inserted into composed pipelines, in the order given, after the features' own insertions and before
   * `overrides` apply: the pipeline keeps everything the preset composes for it, guard steps included. A patch that
   * names an unknown pipeline or anchor, an anchor found more than once, or a step the pipeline already runs is
   * reported as `preset/patch`. A patch for a pipeline that is also overridden or excluded changes nothing in the
   * result and is reported as `preset/patch-replaced`; a guard step it added and the override drops is reported as
   * `preset/override-drops-guard`. The anchor names a step of the composed list as the features leave it: `authz.requireRole` and `events.relay`
   * are added afterwards and cannot be anchors. `presetModuleConfig()` and `presetAuthzPipelines()` do not see patches.
   */
  patches?: readonly PresetPatch<C, S>[]
  /**
   * Per overridden pipeline, the guard steps its override drops on purpose, each mapped to the step that takes
   * its place: `{ deletePage: { "authz.require:pages.delete": "authz.require:pages.manage" } }`. A guard step
   * checks the caller or the input (`authn.requireUser`, `authn.requireRecentAuth:`, `authz.require:`,
   * `validate.*`, `sanitize.*`, `references.check`, `references.guard`); an override that drops one is logged as
   * `preset/override-drops-guard` unless it is listed here and the override runs the replacement, itself a guard
   * step. `mfa.check` and `ratelimit.check:` cannot be replaced: turn the `mfa` feature off, or set `unlimitedLogin`
   * for the rate limits of `login` and `setupSecondFactor`. An entry for a pipeline without an override, or for a
   * step its override keeps, is reported under the same code.
   */
  dropGuards?: Partial<Record<PresetPipelineName<C>, Readonly<Record<string, NoInfer<S>>>>>
  /**
   * Declares that something in front of the server limits sign-ins: `login` and `setupSecondFactor` run without
   * `ratelimit.check:` and `ratelimit.rememberDevice:` steps, and `presetModuleConfig()` names them in the
   * `unlimitedPublicWrites` of `authz-roles` when it gets the same value. Pass one `PresetPipelineChanges` object to both.
   */
  unlimitedLogin?: boolean
  /**
   * `{ recordChanges: true }` makes the `audit` feature record which account deleted content, a translation or
   * media, saved the settings, changed redirects, prepared a restore or applied migrations, and the roles an
   * account got through `updateUser`: the pipelines `auditContentDeletions`, `auditMediaDeletions`, `auditSettings`,
   * `auditRedirects`, `auditRestore` and `auditMigrations`, and the events `setRedirects`, `removeAutoRedirect`
   * and `replicationRestore` emit for them (with the `delivery` feature `setRedirects` and `removeAutoRedirect`
   * emit theirs without it too, for `requeueRedirectCoverage`). Default off: the preset composes what it composes without the option.
   * This is the only place the option lives; `presetModuleConfig()` refuses it. `true` without the `audit` feature,
   * a value that is not a boolean and any other key are reported as `preset/audit-changes-unused` and
   * `preset/audit-option`. Clear the recording with the employee representation where one exists before switching
   * it on.
   *
   * `{ recordTransferFailures: true }` makes the `audit` feature, with `transfer`, also record a failed import or
   * export with the account that started it, as it does a finished one. Default off, separate from `recordChanges`;
   * the inbox message about the failure does not depend on it. `presetModuleConfig()` refuses it as well, and
   * `true` without the `audit` feature is reported as `preset/audit-transfer-failures-unused`.
   */
  audit?: { recordChanges?: boolean; recordTransferFailures?: boolean }
  /**
   * Runs `migrations.upgrade:<collection>` right after `revisions.restore:<collection>` in every restore pipeline,
   * so a restored revision passes through the migrations applied since it was recorded. On by default with the
   * `migrations` and `revisions` features; `false` restores a revision as it was recorded. `true` without both
   * features makes `definePreset()` warn with `preset/migrate-on-restore-unused`.
   */
  migrateOnRestore?: boolean
  /**
   * The collections, single documents by their name and the base's `settings` and `redirects` among them, whose writes over HTTP may go without `expectedUpdatedAt`: the
   * last write wins and silently replaces what another editor saved meanwhile. Every other `content.set:`,
   * `content.update:` and `content.removeTranslation:` step of a pipeline served over HTTP requires it
   * (`?expectedUpdatedAt=required`), and a request without it is refused with `400 VALIDATION`. A hand-written
   * override that writes a collection not listed here without requiring it is reported as
   * `preset/write-without-precondition`; `requirePrecondition()` writes the step for it. `media` stands for the alt
   * text, title and description of a file and the focus and crops of an image: unless it is listed,
   * `media.expectTexts` before `media.update` and `images.expectFraming` before `images.setFraming` refuse a change of
   * them without the parameter. Renaming and moving a file never needs it.
   */
  lastWriteWins?: readonly (Extract<keyof C, string> | 'settings' | 'redirects' | 'media')[]
  exclude?: readonly PresetPipelineName<C>[]
  schedules?: Partial<Record<CronPipelineName, string>>
  exportDir?: string
  /**
   * The slug served at a locale's root. Defaults to the `routes.pages.home` of the `site-default` entry in
   * `modules`, else `"home"`; a value that differs from that entry is reported as `preset/home-slug`.
   */
  homeSlug?: string
  /**
   * Single collections, `settings` among them, whose public read shows the default language's content where another
   * language holds `null`. Editor reads and exports never do. A name that is no single collection is reported as
   * `preset/single-fallback`.
   */
  singlesWithFallback?: readonly (Extract<keyof C, string> | 'settings')[]
}

export interface Preset {
  pipelines: PipelineDefinition[]
  triggers: TriggerConfig[]
}

/**
 * One violation or warning `checkPreset()` found while composing a preset: a stable `code`, the pipeline it
 * concerns when there is one, and a human-readable `message`, with the fix in `hint` where it is stated apart.
 * `definePreset()` throws the message of the first problem it meets, followed by a `hint:` line if there is one, and
 * keeps both for a warning.
 */
export interface PresetProblem {
  code: string
  pipeline?: string
  message: string
  /** What to do about it, on a warning or problem whose fix is stated apart from the cause. */
  hint?: string
}

/** A warning, which always says what to do about it apart from the cause. */
export type PresetWarning = PresetProblem & { hint: string }

export interface PresetSink {
  report(problem: PresetProblem): void
  /** A condition the preset still composes with, which the operator should fix. */
  warn(problem: PresetWarning): void
  /** A consequence of the configuration the operator may want to know about, which needs no fix. */
  note(problem: PresetProblem): void
}

/**
 * A sink that throws at the first reported problem, with its message and a `hint:` line if it has one, keeps each warning for the boot and logs each
 * note with `console.info` — `definePreset()`'s own behaviour. Before it throws it logs every warning kept so far,
 * those of `presetModuleConfig()` and the config helpers included, with its fix and `console.warn`, since no boot
 * follows.
 */
export function throwSink(): PresetSink {
  return {
    report(problem) {
      for (const { message, hint } of collectedHostWarnings())
        console.warn(hint === undefined ? message : `${message}\n  hint: ${hint}`)
      throw new Error(problem.hint === undefined ? problem.message : `${problem.message}\n  hint: ${problem.hint}`)
    },
    warn({ code, message, hint, pipeline }) {
      collectHostWarning({ check: code, message, hint, ...(pipeline === undefined ? {} : { pipeline }) })
    },
    note(problem) {
      console.info(problem.message)
    },
  }
}

/** A sink that records every problem and every warning and never throws — what `checkPreset()` composes with. */
export function collectSink(
  into: PresetProblem[],
  warnings: PresetProblem[] = [],
  notes: PresetProblem[] = [],
): PresetSink {
  return {
    report(problem) {
      into.push(problem)
    },
    warn(problem) {
      warnings.push(problem)
    },
    note(problem) {
      notes.push(problem)
    },
  }
}

export interface CheckPresetResult {
  preset: Preset
  problems: PresetProblem[]
  /** The conditions `definePreset()` keeps as boot warnings instead of throwing, such as `preset/references-needs-schemas`. */
  warnings: PresetProblem[]
  /** What the configuration leaves out on purpose, such as a block collection whose editors cannot hide blocks; `definePreset()` logs these with `console.info`. */
  notes: PresetProblem[]
}

/**
 * Composes a preset like `definePreset()`, but never throws, logs or keeps anything: every violation it finds is collected
 * into `problems` instead, every warning into `warnings`, and composition keeps going as far as it safely can (an override naming an existing
 * pipeline is still applied exactly as given, so a boot check downstream sees what the consumer wrote).
 */
export function checkPreset<
  C extends Record<string, CollectionModel> = Record<string, CollectionModel>,
  S extends string = PresetStep,
>(options: PresetOptions<C, S>): CheckPresetResult {
  const problems: PresetProblem[] = []
  const warnings: PresetProblem[] = []
  const notes: PresetProblem[] = []
  const preset = buildPreset(options, collectSink(problems, warnings, notes))
  return { preset, problems, warnings, notes }
}

const featureFactories: Record<Feature, (context: PresetContext) => FeatureModule> = {
  ratelimit,
  sanitizeSvg,
  references,
  links,
  delivery,
  redirects,
  images,
  replication,
  migrations,
  audit,
  insights,
  eventsQueue,
  workflow,
  revisions,
  trash,
  mfa,
  presence,
  inbox,
  transfer,
  bulk,
}

function featureKeys(factories: Record<Feature, unknown>): readonly Feature[] {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- Object.keys always returns string[]; factories is declared Record<Feature, unknown> so its keys are exactly Feature
  return Object.keys(factories) as Feature[]
}

export const featureOrder: readonly Feature[] = featureKeys(featureFactories)

const VALIDATE_JSONSCHEMA_MODULE = '@michaelthielemann/kestrel-validate-jsonschema'
const RATELIMIT_FEATURE: Feature = 'ratelimit'
const EVENTS_BUS_MODULE = '@michaelthielemann/kestrel-events-inmemory'
const EVENTS_QUEUE_MODULE = '@michaelthielemann/kestrel-events-queue'
const EVENTS_DIRECT_MODULE = '@michaelthielemann/kestrel-events-direct'
const DELIVERY_STATIC_MODULE = '@michaelthielemann/kestrel-delivery-static'
const PAGE_RENDER_LANE = 'pages'
const INDEX_EXPORT_LANE = 'indexes'
const DATA_EXPORT_LANE = 'data'
const IMAGE_VARIANT_LANE = 'variants'
const PUBLISH_LANE = 'publish'
const PUBLISH_PAGE_PIPELINE = 'publishPage'

/** The events the standard modules raise on their own, outside any `events.emit` step, keyed by module. */
export const MODULE_EMITS: Readonly<Record<string, readonly string[]>> = {
  '@michaelthielemann/kestrel-authn-multi': ['user.passwordSet', 'user.rolesSet'],
  '@michaelthielemann/kestrel-bulk-default': ['bulk.finished'],
  '@michaelthielemann/kestrel-delivery-static': [
    'delivery.outputStale',
    'delivery.indexesStale',
    'delivery.llmsStale',
    'delivery.searchStale',
    'delivery.dataStale',
    'delivery.pathsChanged',
  ],
  '@michaelthielemann/kestrel-images-default': ['images.variantsChanged'],
  '@michaelthielemann/kestrel-mfa-totp': ['user.secondFactorReset'],
  '@michaelthielemann/kestrel-migrations-default': ['migrations.applied'],
  '@michaelthielemann/kestrel-redirects-default': ['redirects.stale'],
  '@michaelthielemann/kestrel-site-default': ['site.pathsMoved'],
  '@michaelthielemann/kestrel-transfer-default': ['transfer.finished', 'transfer.failed'],
  '@michaelthielemann/kestrel-workflow-default': ['workflow.due', 'workflow.missed'],
}

/** The event-triggered pipelines the `eventsQueue` module's relay may keep in the request; see `relayPipelinesFor`. */
export const RELAY_CANDIDATE_PIPELINES = ['publishPage', 'unpublishPage'] as const

/** What `relayPipelinesFor` and `lanesFor` read besides the feature list. */
export interface QueueWiring {
  /** `true` moves `publishPage` out of the relay into a lane of its own; see `PresetEventsQueue.publishInLane`. */
  publishInLane?: boolean
  /** `true` (media-default's `replaceOriginals`) adds `refreshImageVariants` to the lane of `generateImageVariants`, since it renders as well. */
  replaceOriginals?: boolean
  /** `true` while delivery-static writes search index files (`search.enabled`), which adds `refreshSearch`. */
  search?: boolean
  /** `true` while delivery-static writes data files (`data.collections`), which adds `refreshData`. */
  data?: boolean
  /** `false` for a content model without `pages`, which records no automatic redirects and so has no `refreshRedirects`. */
  pages?: boolean
}

/**
 * The `relayPipelines` that `presetModuleConfig()` gives the queue's relay: `RELAY_CANDIDATE_PIPELINES` when
 * `features` includes `delivery`, otherwise `[]`; with `publishInLane` and `eventsQueue`, `publishPage` is left
 * out because its lane takes it. It reads only the feature list, not the composed pipelines; `definePreset()`
 * checks the configured names against what it composes.
 */
export function relayPipelinesFor(features: readonly Feature[], wiring: QueueWiring = {}): string[] {
  if (!features.includes('delivery')) return []
  const laned = wiring.publishInLane === true && features.includes('eventsQueue')
  return RELAY_CANDIDATE_PIPELINES.filter((name) => !laned || name !== PUBLISH_PAGE_PIPELINE)
}

/**
 * The `lanes` that `presetModuleConfig()` gives the queue: with `eventsQueue`, `pages` (`republishOutput`,
 * `refreshLlms`, with `search` `refreshSearch`), `indexes` (`refreshIndexes`) and with `data` `data` (`refreshData`) when `features` includes `delivery`, and `variants`
 * (`generateImageVariants`, and `refreshImageVariants` with `replaceOriginals`) when it includes `images`; `{}` otherwise. With `publishInLane` and `delivery`, `publish`
 * (`publishPage`) is added. Every pipeline it leaves out runs in the
 * queue's main lane. `definePreset()` checks the configured lanes against what it composes.
 */
export function lanesFor(features: readonly Feature[], wiring: QueueWiring = {}): Record<string, string[]> {
  if (!features.includes('eventsQueue')) return {}
  const lanes: Record<string, string[]> = {}
  if (features.includes('delivery')) {
    lanes[PAGE_RENDER_LANE] = [
      REPUBLISH_OUTPUT_PIPELINE,
      REFRESH_LLMS_PIPELINE,
      ...(wiring.search === true ? [REFRESH_SEARCH_PIPELINE] : []),
    ]
    lanes[INDEX_EXPORT_LANE] = [REFRESH_INDEXES_PIPELINE]
    if (wiring.data === true) lanes[DATA_EXPORT_LANE] = [REFRESH_DATA_PIPELINE]
    if (wiring.publishInLane === true) lanes[PUBLISH_LANE] = [PUBLISH_PAGE_PIPELINE]
  }
  if (features.includes('images'))
    lanes[IMAGE_VARIANT_LANE] =
      wiring.replaceOriginals === true ? ['generateImageVariants', 'refreshImageVariants'] : ['generateImageVariants']
  return lanes
}

/**
 * The `delayMs` that `presetModuleConfig()` gives the queue: with `eventsQueue` and `delivery`,
 * `refreshIndexes` 1000 ms and `refreshLlms` 3000 ms (with `search` `refreshSearch` 3000 ms, with `data` `refreshData` 1000 ms), so one export
 * follows a burst of saves and llms-full.txt and the search index trail the re-renders a save marks; with `eventsQueue`
 * and `redirects`, `refreshRedirects` 1000 ms, so one redirects.json follows many moved pages; `{}` otherwise. `definePreset()` checks the configured names against what
 * it composes.
 */
export function delaysFor(features: readonly Feature[], wiring: QueueWiring = {}): Record<string, number> {
  if (!features.includes('eventsQueue')) return {}
  const delays: Record<string, number> = {}
  if (features.includes('delivery')) {
    delays[REFRESH_INDEXES_PIPELINE] = INDEX_EXPORT_DELAYS.refreshIndexes
    delays[REFRESH_LLMS_PIPELINE] = INDEX_EXPORT_DELAYS.refreshLlms
    if (wiring.search === true) delays[REFRESH_SEARCH_PIPELINE] = INDEX_EXPORT_DELAYS.refreshSearch
    if (wiring.data === true) delays[REFRESH_DATA_PIPELINE] = INDEX_EXPORT_DELAYS.refreshData
  }
  if (features.includes('redirects') && wiring.pages !== false)
    delays[PATH_PIPELINES.refreshRedirects] = INDEX_EXPORT_DELAYS.refreshRedirects
  return delays
}

const CONDITIONAL_CRON_HINTS: Record<string, string> = {
  [AUDIT_PRUNE_PIPELINE]: `module "${AUDIT_MODULE}" has no "${AUDIT_RETENTION_KEY}", so there is nothing to prune – pass audit: { ${AUDIT_RETENTION_KEY} } to presetModuleConfig()`,
  [MEDIA_TRASH_PIPELINES.purgeExpired]: `module "${MEDIA_TRASH_MODULE}" has no "${MEDIA_TRASH_RETENTION_KEY}", so there is no trash to empty – leave media.${MEDIA_TRASH_RETENTION_KEY} of presetModuleConfig() above 0`,
}

const AUDIT_CHANGES_HINT = 'the preset composes it only with audit: { recordChanges: true } in definePreset()'

const CONDITIONAL_PIPELINE_HINTS: Record<string, string> = {
  ...Object.fromEntries(Object.values(AUDIT_CHANGE_PIPELINES).map((name) => [name, AUDIT_CHANGES_HINT])),
  [SESSION_TIMES_PIPELINE]: `module "${IDLE_SESSION_MODULE}" has no "${IDLE_TIMEOUT_KEY}", so the preset does not compose it – pass session: { ${IDLE_TIMEOUT_KEY} } to presetModuleConfig()`,
}

const AUDIT_SWITCHES = ['recordChanges', 'recordTransferFailures'] as const

function auditSwitchesOf(
  audit: unknown,
  enabledFeatures: ReadonlySet<Feature>,
  sink: PresetSink,
): Record<(typeof AUDIT_SWITCHES)[number], boolean> {
  const off = { recordChanges: false, recordTransferFailures: false }
  if (audit === undefined) return off
  if (typeof audit !== 'object' || audit === null || Array.isArray(audit)) {
    sink.report({
      code: 'preset/audit-option',
      message: 'preset: option audit must be an object, { recordChanges?: boolean, recordTransferFailures?: boolean }',
    })
    return off
  }
  const unknown = Object.keys(audit).filter((key) => !(AUDIT_SWITCHES as readonly string[]).includes(key))
  if (unknown.length > 0) {
    sink.report({
      code: 'preset/audit-option',
      message: `preset: option audit takes only recordChanges and recordTransferFailures, not ${unknown.map((key) => `"${key}"`).join(', ')} – retentionDays and recordAttemptedUsername belong to presetModuleConfig()`,
    })
    return off
  }
  const result = { ...off }
  for (const key of AUDIT_SWITCHES) {
    const value: unknown = Reflect.get(audit, key)
    if (value !== undefined && typeof value !== 'boolean') {
      sink.report({ code: 'preset/audit-option', message: `preset: audit.${key} must be true or false` })
      continue
    }
    if (value === true && !enabledFeatures.has('audit')) {
      const code =
        key === 'recordTransferFailures' ? 'preset/audit-transfer-failures-unused' : 'preset/audit-changes-unused'
      sink.report({ code, message: `preset: audit.${key} needs the feature "audit" – without it nothing is recorded` })
      continue
    }
    result[key] = value === true
  }
  return result
}

function notComposedNote(name: string): string {
  const hint = CONDITIONAL_PIPELINE_HINTS[name]
  return hint === undefined ? '' : ` – ${hint}`
}

const SQLITE_MODULE = '@michaelthielemann/kestrel-persistence-sqlite'

function warnHandWrittenModules(modules: PresetOptions['modules'], sink: PresetSink): void {
  const database = modules.find((entry) => entry.use === SQLITE_MODULE)
  if (database === undefined || modules.some((entry) => entry.defaults?.from === 'preset')) return
  sink.warn({
    code: 'preset/hand-written-modules',
    message:
      'preset: the module list does not come from presetModuleConfig(), so the settings it derives and the upgrade rules that rewrite its output do not reach the list',
    hint: 'build the list with presetModuleConfig(), put differences into overrides and append modules of your own; see "What the builder expands to" in docs/consuming-kestrel-web.md',
  })
}

function validatePrivatePrefixes(modules: readonly { use: string; config?: unknown }[], sink: PresetSink): void {
  for (const { source, other } of prefixOverlaps(modules)) {
    const kept = `preset: ${source.use} keeps ${source.holds} under "${source.prefix}" (its \`${source.key}\`), which overlaps the ${other.kind} prefix "${other.prefix}" (${other.setting})`
    const effect = other.kind === 'public' ? 'a bucket or static host may serve' : 'of files other users may read'
    sink.report({
      code: other.kind === 'public' ? 'preset/private-prefix-public' : 'preset/private-prefix-media',
      message: `${kept} ${effect} – choose a ${source.key} outside every ${other.kind} prefix`,
    })
  }
  for (const source of unprotectedPrefixes(modules)) {
    sink.warn({
      code: 'preset/private-prefix-readable',
      message: `preset: ${source.use} keeps ${source.holds} under "${source.prefix}", which privatePrefixes of blobstore-filesystem does not name, so other users of the machine can read the new files`,
      hint: `add "${source.prefix}" to privatePrefixes of the blob store`,
    })
  }
}

function strings(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : undefined
}

function configuredRelayPipelines(modules: readonly { use: string; config?: unknown }[]): string[] | undefined {
  const config = parsedConfigOf(modules, EVENTS_QUEUE_MODULE)
  return config === undefined || !isWritten(config, 'relayPipelines')
    ? undefined
    : strings(valueOf(config, 'relayPipelines'))
}

function configuredLanes(modules: readonly { use: string; config?: unknown }[]): Map<string, string[]> | undefined {
  const config = parsedConfigOf(modules, EVENTS_QUEUE_MODULE)
  const lanes = config === undefined || !isWritten(config, 'lanes') ? undefined : valueOf(config, 'lanes')
  if (!isRecord(lanes)) return undefined
  return new Map(Object.entries(lanes).map(([lane, entry]): [string, string[]] => [lane, strings(entry) ?? []]))
}

function configuredDelayMap(
  modules: readonly { use: string; config?: unknown }[],
): Record<string, unknown> | undefined {
  const config = parsedConfigOf(modules, EVENTS_QUEUE_MODULE)
  const delays = config === undefined || !isWritten(config, 'delayMs') ? undefined : valueOf(config, 'delayMs')
  return isRecord(delays) ? delays : undefined
}

function configuredDelays(modules: readonly { use: string; config?: unknown }[]): string[] {
  return Object.keys(configuredDelayMap(modules) ?? {})
}

function writtenDependencies(
  modules: readonly { use: string; config?: unknown }[],
): Record<string, unknown> | undefined {
  const config = parsedConfigOf(modules, DELIVERY_STATIC_MODULE)
  const dependencies = config === undefined ? undefined : config.raw.dependencies
  return isRecord(dependencies) ? dependencies : undefined
}

function configuredIndexesDelay(modules: readonly { use: string; config?: unknown }[]): unknown {
  return writtenDependencies(modules)?.indexesDelayMs
}

function configuredLaneMembers(modules: readonly { use: string; config?: unknown }[]): string[] | undefined {
  const lanes = configuredLanes(modules)
  return lanes === undefined ? undefined : [...lanes.values()].flat()
}

function configuredRenderMode(modules: readonly { use: string; config?: unknown }[]): unknown {
  const config = parsedConfigOf(modules, DELIVERY_STATIC_MODULE)
  if (config === undefined) return 'background'
  const dependencies = config.parsed === undefined ? writtenDependencies(modules) : config.parsed.dependencies
  const render = isRecord(dependencies) ? dependencies.render : undefined
  return render ?? 'background'
}

const GUARD_STEPS: ReadonlySet<string> = new Set(['authn.requireUser', 'mfa.check'])
const GUARD_STEP_PREFIXES = [
  'authn.requireRecentAuth:',
  'authz.require:',
  'ratelimit.check:',
  'validate.',
  'sanitize.',
  'references.check',
  'references.guard',
]
const SIGN_IN_PIPELINES: ReadonlySet<string> = new Set(['login', 'setupSecondFactor'])

function irreplaceableGuardHint(name: string, step: string): string | undefined {
  if (step === 'mfa.check') return 'keep it, or turn the "mfa" feature off, which dropGuards cannot replace'
  if (!step.startsWith('ratelimit.check:')) return undefined
  if (SIGN_IN_PIPELINES.has(name))
    return 'keep it, or set unlimitedLogin: true when something in front of the server limits sign-ins, which dropGuards cannot replace'
  return 'keep it; every preset limits password checks, which dropGuards cannot replace'
}

/** Whether `step` checks the caller or the input: the steps an override should not drop without a replacement. */
export function isGuardStep(step: string): boolean {
  return GUARD_STEPS.has(step) || GUARD_STEP_PREFIXES.some((prefix) => step.startsWith(prefix))
}

const WRITE_COMPANIONS: Readonly<Record<string, string>> = {
  'revisions.record': 'a save through it records no revision',
  'revisions.remove': "a delete through it leaves the item's revisions behind",
  'content.trash': 'a delete through it keeps nothing in the trash',
  'content.trashTranslation': 'removing a translation through it keeps nothing in the trash',
  'references.index':
    'the reference index keeps the references from before a save, so the delete guard decides on stale entries until the index is rebuilt',
  'references.unindex': 'the reference index keeps the references of a deleted item until it is rebuilt',
  'references.recheck': 'the report of broken references misses the change until the nightly scan',
  'references.dropReferenced': 'what is still used is deleted for good along with the rest',
  'links.extract': 'the link index misses the links a save adds or removes until it is rebuilt',
  'links.unextract': 'the link index keeps the links of a deleted item until it is rebuilt',
}

function stepName(step: string): string {
  return step.split(/[:?]/, 1)[0] ?? step
}

const PUBLIC_READ_STEPS: ReadonlySet<string> = new Set([
  'content.get',
  'content.dropUndeclared',
  'site.resolveLinks',
  'site.omitHiddenBlocks',
])

/** Whether `step` keeps a revision, the reference index or the link index in step with a content write or delete. */
export function isWriteCompanion(step: string): boolean {
  return Object.hasOwn(WRITE_COMPANIONS, stepName(step))
}

function isSanitizeStep(step: string): boolean {
  return step.startsWith('validate.sanitize') || step.startsWith('sanitize.')
}

function droppedSteps(
  before: Record<string, readonly PresetEntry[]>,
  after: Record<string, readonly PresetEntry[]>,
  names: Iterable<string>,
  selects: (step: string) => boolean,
): Map<string, string[]> {
  const dropped = new Map<string, string[]>()
  for (const name of names) {
    const composed = before[name]
    const overridden = after[name]
    if (composed === undefined || overridden === undefined) continue
    const kept = new Set(pipelineSteps(overridden))
    const lost = [...new Set(pipelineSteps(composed))].filter((step) => selects(step) && !kept.has(step))
    if (lost.length > 0) dropped.set(name, lost)
  }
  return dropped
}

function dropsGuardMessage(
  name: string,
  step: string,
  overridden: readonly PresetEntry[],
  dropGuards: Readonly<Record<string, string>> | undefined,
): string | undefined {
  const head = `preset: override for "${name}" drops guard step "${step}" – `
  const hint = irreplaceableGuardHint(name, step)
  if (hint !== undefined) return `${head}the preset checks the caller or the input there; ${hint}`
  const replacement = dropGuards?.[step]
  const bare = step.replace(/\?origin=(?:trash|revision)$/, '')
  const holder = step.endsWith('?origin=revision') ? 'the older version' : 'the trash'
  if (replacement === undefined && bare !== step && pipelineSteps(overridden).includes(bare)) {
    return `${head}the override runs "${bare}" without the argument; write "${step}", which takes the value as what ${holder} holds, not as new input`
  }
  if (replacement === undefined)
    return `${head}the preset checks the caller or the input there; keep it, or name the step that replaces it in dropGuards: { ${name}: { "${step}": "<step>" } }`
  if (isSanitizeStep(step) && !isSanitizeStep(replacement))
    return `${head}dropGuards replaces it with "${replacement}", which sanitizes nothing; name a sanitize step the override runs in its place`
  if (!isGuardStep(replacement))
    return `${head}dropGuards replaces it with "${replacement}", which checks neither the caller nor the input; name a guard step the override runs in its place`
  if (pipelineSteps(overridden).includes(replacement)) return undefined
  return `${head}dropGuards replaces it with "${replacement}", which the override does not run; add that step to the override`
}

function emitsOf(entries: readonly PresetEntry[]): string[] {
  return pipelineSteps(entries).flatMap((step) =>
    step.startsWith('events.emit:') ? [step.slice('events.emit:'.length).split('?')[0] ?? ''] : [],
  )
}

function emittedEvents(
  pipelines: Record<string, readonly PresetEntry[]>,
  modules: readonly { use: string }[],
): Set<string> {
  const events = new Set(Object.values(pipelines).flatMap(emitsOf))
  for (const entry of modules) for (const event of MODULE_EMITS[entry.use] ?? []) events.add(event)
  return events
}

function hasRedirectsRulesSchema(config: unknown): boolean {
  if (typeof config !== 'object' || config === null || !('schemas' in config)) return false
  const schemas = (config as { schemas?: unknown }).schemas
  return typeof schemas === 'object' && schemas !== null && 'redirects.rules' in schemas
}

function missingReferenceSchemas(
  modules: readonly { use: string; config?: unknown }[],
  collections: Record<string, CollectionModel>,
  fieldTypes: FieldTypes | undefined,
  collectionsUi: Record<string, unknown> | undefined,
): string[] {
  const referencesModule = modules.find((entry) => entry.use === REFERENCES_MODULE)
  const validateModule = modules.find((entry) => entry.use === VALIDATE_JSONSCHEMA_MODULE)
  if (referencesModule === undefined || validateModule === undefined) return []
  const required = requiredReferenceSchemaKeys(collections, schemasOf(effectiveModuleConfig(validateModule)) ?? {}, {
    ...(fieldTypes === undefined ? {} : { fieldTypes }),
    ...(collectionsUi === undefined ? {} : { collectionsUi }),
  })
  const present = new Set(Object.keys(schemasOf(effectiveModuleConfig(referencesModule)) ?? {}))
  return required.filter((key) => !present.has(key))
}

const PAGE_REQUIRING_FEATURES: readonly Feature[] = ['references', 'links', 'delivery']

const COLLECTION_NAME_PATTERN = /^[a-z][a-z0-9_]*$/
const SERVER_ROUTE_NAMES = ['site', 'media', 'users', 'health', 'login', 'logout', 'me', 'admin', 'routes']
const ADMIN_PAGE_NAMES = ['insights', 'login', 'media', 'references', 'system', 'users']
const COLLECTIONS_WITH_OWN_PIPELINES = new Set(['pages', 'settings', 'redirects'])
let reservedNames: ReadonlyMap<string, string> | undefined

function httpPathOf(trigger: TriggerConfig): string | undefined {
  return 'http' in trigger ? trigger.http.split(' ')[1] : undefined
}

function checkWorkflow(
  modules: readonly { use: string; config?: unknown }[],
  collections: Record<string, CollectionModel>,
  collectionsUi: Record<string, WorkflowUi> | undefined,
  sink: PresetSink,
): WorkflowDefinitions | undefined {
  const resolved = resolveWorkflowDefinitions(modules, collections)
  if (resolved === undefined) return {}
  if ('problem' in resolved) {
    sink.report({ code: 'preset/workflow-definition', message: `preset: ${resolved.problem}` })
    return undefined
  }
  for (const finding of workflowProblems(resolved.definitions, collections, collectionsUi)) sink.report(finding)
  for (const finding of workflowConsistencyFindings(modules, resolved.definitions, collections)) sink.report(finding)
  for (const { collection, transition, permission } of unheldPermissions(modules, resolved.definitions)) {
    sink.warn({
      code: 'preset/workflow-permission-unheld',
      message: `preset: no role holds "${permission}", which transition "${transition}" of "${collection}" requires, so only a role with "*" can run it`,
      hint: `grant "${permission}" to a role`,
    })
  }
  return resolved.definitions
}

/**
 * Every collection name the preset keeps for itself, with the reason: the prefix of every
 * `authz.require:<prefix>.*` permission its own pipelines (base and every feature) require, the first
 * segment of each of its own HTTP routes and the segment after `/admin/`, the server's own routes (those the
 * layer's Nitro server answers before the trigger table included) and the admin's own pages. `pages`, `settings` and `redirects` are collections the preset composes itself and
 * are never reserved.
 */
export function reservedCollectionNames(): ReadonlyMap<string, string> {
  if (reservedNames !== undefined) return reservedNames
  const reasons = new Map<string, string>()
  const add = (name: string | undefined, reason: string): void => {
    if (
      name === undefined ||
      !COLLECTION_NAME_PATTERN.test(name) ||
      COLLECTIONS_WITH_OWN_PIPELINES.has(name) ||
      reasons.has(name)
    )
      return
    reasons.set(name, reason)
  }
  const context: PresetContext = {
    exportDir: '',
    homeSlug: 'home',
    collections: DEFAULT_COLLECTIONS,
    customFields: {},
    mediaTrash: true,
    mediaReplace: true,
    mediaStrip: true,
    idleSession: true,
  }
  const own: Array<{ pipelines: Record<string, readonly PresetEntry[]>; triggers: readonly TriggerConfig[] }> = [
    {
      pipelines: basePipelines(context, DEFAULT_COLLECTIONS),
      triggers: canonicalTriggers.map((entry) => entry.trigger),
    },
    ...featureOrder.map((feature) => {
      const module = featureFactories[feature](context)
      return { pipelines: module.pipelines, triggers: module.triggers ?? [] }
    }),
  ]
  for (const { pipelines } of own) {
    for (const [pipeline, steps] of Object.entries(pipelines)) {
      for (const step of pipelineSteps(steps)) {
        const prefix = /^authz\.require:([a-z][a-z0-9_]*)\./.exec(step)?.[1]
        add(
          prefix,
          `the preset's pipeline "${pipeline}" requires "${prefix ?? ''}.*" permissions, which the collection's own permissions would grant`,
        )
      }
    }
  }
  for (const { triggers } of own) {
    for (const trigger of triggers) {
      const path = httpPathOf(trigger)
      if (path === undefined) continue
      const [first, second] = path.split('/').filter((segment) => segment !== '')
      add(first, `the preset's route ${path} starts with it`)
      if (first === 'admin') add(second, `the preset's route ${path} lies where the collection's admin routes would`)
    }
  }
  for (const name of SERVER_ROUTE_NAMES) add(name, `the server answers /${name} itself`)
  for (const { method, path } of Object.values(LAYER_ROUTES)) {
    const first = path.split('/').filter((segment) => segment !== '')[0]
    add(first, `the server answers ${method} ${path} itself, before the collection's route is reached`)
  }
  for (const name of ADMIN_PAGE_NAMES) add(name, `the admin has its own page /admin/${name}`)
  reservedNames = reasons
  return reasons
}
const AUTHZ_MODULE = '@michaelthielemann/kestrel-authz-roles'
const CONTENT_DEFAULT_MODULE = '@michaelthielemann/kestrel-content-default'
const MIGRATIONS_MODULE = '@michaelthielemann/kestrel-migrations-default'

function anonymousPermissions(modules: readonly { use: string; config?: unknown }[]): string[] | undefined {
  const config = parsedConfigOf(modules, AUTHZ_MODULE)
  return config === undefined || !isWritten(config, 'anonymous') ? undefined : strings(valueOf(config, 'anonymous'))
}

function siteDefaultHome(modules: readonly { use: string; config?: unknown }[]): string | undefined {
  const home = routeOptions(modules, 'pages')?.home
  return typeof home === 'string' ? home : undefined
}

function validateHomeSlug(
  homeSlug: string | undefined,
  modules: readonly { use: string; config?: unknown }[],
  sink: PresetSink,
): void {
  const home = siteDefaultHome(modules)
  if (homeSlug === undefined || home === undefined || home === homeSlug) return
  sink.report({
    code: 'preset/home-slug',
    message: `preset: homeSlug "${homeSlug}" differs from site-default's home "${home}" – pass the same homeSlug to presetModuleConfig() and definePreset(), or leave it out of definePreset(), which then takes site-default's`,
  })
}

interface UncheckedFieldSchema {
  key: string
  pipeline: string
}

function uncheckedFieldSchemas(
  modules: readonly { use: string; config?: unknown }[],
  collections: Record<string, CollectionModel>,
  collectionsUi: PresetOptions['collectionsUi'],
  composed: Record<string, readonly PresetEntry[]>,
  pipelines: Record<string, readonly PresetEntry[]>,
): UncheckedFieldSchema[] {
  const inlineKeys = new Set(
    modules
      .filter((entry) => entry.use === VALIDATE_JSONSCHEMA_MODULE)
      .flatMap((entry) => Object.entries(schemasOf(effectiveModuleConfig(entry)) ?? {}))
      .flatMap(([key, schema]) => (typeof schema === 'string' ? [] : [key])),
  )
  const unchecked: UncheckedFieldSchema[] = []
  for (const key of inlineKeys) {
    const dot = key.indexOf('.')
    const collection = key.slice(0, dot)
    const model = dot === -1 ? undefined : collections[collection]
    if (model === undefined || !Object.hasOwn(model.fields, key.slice(dot + 1))) continue
    const verbs = collectionVerbs(collection, model, collectionsUi?.[collection])
    for (const pipeline of new Set([verbs.create, verbs.update, verbs.set])) {
      const steps = pipeline === undefined ? undefined : pipelines[pipeline]
      if (pipeline === undefined || steps === undefined) continue
      const check = `validate.check:${key}`
      if (pipelineSteps(steps).includes(check) || pipelineSteps(composed[pipeline] ?? []).includes(check)) continue
      unchecked.push({ key, pipeline })
    }
  }
  return unchecked
}

function isSlugField(field: unknown): boolean {
  return field === 'slug' || (typeof field === 'object' && field !== null && 'type' in field && field.type === 'slug')
}

function validateMounts(
  collections: Record<string, CollectionModel>,
  modules: readonly { use: string; config?: unknown }[],
  sink: PresetSink,
): void {
  const mounting = Object.entries(collections).filter(([, model]) => model.mount === true)
  for (const [name, model] of mounting) {
    if (name === 'pages' || name === 'page' || model.kind !== 'multi')
      sink.report({
        code: 'preset/mount-invalid',
        message: `preset: collection "${name}" declares mount: true, but only a multi collection other than "pages" and "page" can be mounted`,
      })
    else if (!isSlugField(model.fields.slug))
      sink.report({
        code: 'preset/mount-invalid',
        message: `preset: mounted collection "${name}" needs a "slug" field of type "slug" for its public paths`,
      })
  }
  if (mounting.length > 0 && !('pages' in collections))
    sink.report({
      code: 'preset/mount-invalid',
      message: 'preset: a mounted collection lives under a page, which needs a "pages" collection',
    })
  const anonymous = anonymousPermissions(modules)
  if (anonymous === undefined || mounting.length === 0 || !anonymousHolds(anonymous, 'pages.read')) return
  for (const name of routedCollections(collections)) {
    if (anonymousHolds(anonymous, `${name}.read`)) continue
    sink.report({
      code: 'preset/routed-read',
      message: `preset: anonymous callers read pages, so they must hold "${name}.read" too – "${name}" has public paths, and a page path that belongs to it hands the visitor on to its own resolve route`,
    })
  }
}

function validateCollectionNames(collections: Record<string, CollectionModel>, sink: PresetSink): void {
  for (const name of Object.keys(collections)) {
    if (!COLLECTION_NAME_PATTERN.test(name)) {
      sink.report({
        code: 'preset/collection-name-invalid',
        message:
          `preset: collection name "${name}" must match ${COLLECTION_NAME_PATTERN} (lowercase letters, digits and underscores, starting with a letter)` +
          ' – kestrel-content-default and kestrel-validate-jsonschema reject anything else at boot',
      })
    } else {
      const reason = reservedCollectionNames().get(name)
      if (reason !== undefined)
        sink.report({
          code: 'preset/collection-name-reserved',
          message: `preset: collection name "${name}" is reserved: ${reason}`,
        })
    }
  }
}

function isUniqueSlug(field: unknown): boolean {
  return typeof field === 'object' && field !== null && 'unique' in field && field.unique === true
}

function validateRoutedSlugs(collections: Record<string, CollectionModel>, sink: PresetSink): void {
  for (const [name, model] of Object.entries(collections)) {
    if (!isGenericCollection(name) || !isRoutedCollection(name, model) || !isUniqueSlug(model.fields.slug)) continue
    if (parentFieldOf(name, model) === undefined && model.mount !== true) continue
    sink.report({
      code: 'preset/routed-slug-unique',
      message: `preset: "${name}.slug" must not be unique – the public path is what is unique, and a unique slug rejects the same slug under two different parents without naming the page that holds it; remove "unique: true"`,
    })
  }
}

/**
 * Composes a preset from `options`, reporting every violation to `sink` instead of stopping at the first.
 * `throwSink()` reproduces `definePreset()`'s exact behaviour (same thrown text, same order, stops at the
 * first problem); `collectSink()` is what `checkPreset()` uses to keep composing as far as it safely can,
 * so a caller sees every independent problem in one pass. A problem that leaves no safe choice (an
 * override naming a pipeline the preset never composed, an exclude naming one that does not exist) is
 * skipped rather than guessed at; every other pipeline is still composed and, for an override, applied
 * exactly as given so a later boot check sees what the consumer wrote.
 */
export function buildPreset<
  C extends Record<string, CollectionModel> = Record<string, CollectionModel>,
  S extends string = PresetStep,
>(options: PresetOptions<C, S>, sink: PresetSink): Preset {
  const exportDir = options.exportDir ?? resolve(process.env.KESTREL_APP_ROOT ?? process.cwd(), 'data/export')
  const homeSlug = options.homeSlug ?? siteDefaultHome(options.modules) ?? 'home'
  const collections: Record<string, CollectionModel> = options.collections ?? DEFAULT_COLLECTIONS
  validateCollectionNames(collections, sink)
  validateRoutedSlugs(collections, sink)
  validateMounts(collections, options.modules, sink)
  validateHomeSlug(options.homeSlug, options.modules, sink)
  validatePrivatePrefixes(options.modules, sink)
  warnHandWrittenModules(options.modules, sink)
  for (const message of conditionPatternProblems(options.collectionsUi))
    sink.report({ code: 'preset/field-condition-invalid', message: `preset: ${message}` })
  for (const { collection, field } of requiredConditionFields(collections, options.collectionsUi))
    sink.warn({
      code: 'preset/field-condition-required',
      message: `preset: collectionsUi "${collection}" field "${field}" has a condition and is required, so saving is refused while the field is empty and hidden`,
      hint: 'make the field optional, or drop the condition',
    })
  validatePixelLimits(options.modules, sink)
  validateReportVerb(options.modules, sink)
  validateReplicaSiteId(options.modules, sink)
  validateLiveWhen(options.modules, sink)
  validateReplaceEtagGrant(options.modules, sink)
  const mediaAccept = mediaAcceptOverrideFindings(collections, options.collectionsUi)
  for (const message of mediaAccept.problems)
    sink.report({ code: 'preset/media-accept-invalid', message: `preset: ${message}` })
  for (const { message, hint } of mediaAccept.warnings)
    sink.warn({ code: 'preset/media-accept-legacy', message: `preset: ${message}`, hint })
  const relationSettings = relationSettingFindings(collections, options.collectionsUi, options.fieldTypes ?? {})
  for (const problem of relationSettings.problems) sink.report(problem)
  for (const warning of relationSettings.warnings) sink.warn(warning)
  for (const problem of boundConflictProblems(collections, options.collectionsUi)) sink.report(problem)
  const customFields = customFieldTypes(collections, options.fieldTypes ?? {})
  for (const [name, fields] of Object.entries(linkOverrideFields(collections, options.collectionsUi))) {
    customFields[name] = { ...Object.fromEntries(fields.map((field) => [field, 'link'])), ...customFields[name] }
  }
  const boundSchemas = fieldBoundSchemas(collections, options.collectionsUi, options.fieldTypes)
  for (const key of Object.keys(boundSchemas)) {
    const [name = '', field = ''] = key.split('.')
    customFields[name] = { [field]: 'bounds', ...customFields[name] }
  }
  const siteConfig = parsedConfigOf(options.modules, SITE_DEFAULT_MODULE)
  const prefixPrimary = siteConfig !== undefined && valueOf(siteConfig, 'prefixPrimary') === true
  const htmlFields = htmlFieldsOf(collections, options.fieldTypes ?? {}, boundSchemas)
  const context: PresetContext = {
    exportDir,
    homeSlug,
    prefixPrimary,
    collections,
    customFields,
    htmlFields,
    modules: options.modules,
    ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
  }

  const pagesModel = collections.pages
  context.pagesTranslatable = pagesModel !== undefined && pagesModel.kind === 'multi' && hasLocalizedField(pagesModel)

  const enabledFeatures = new Set<Feature>([...options.features, RATELIMIT_FEATURE])
  const configuredModules = new Set(options.modules.map((entry) => entry.use))
  context.eventsQueued = enabledFeatures.has('eventsQueue')
  context.referencesIndexed = enabledFeatures.has('references')
  if (context.referencesIndexed)
    for (const warning of unindexedReferenceWarnings(collections, options.collectionsUi, options.fieldTypes ?? {}))
      sink.warn(warning)
  context.linksIndexed = enabledFeatures.has('links')
  context.presenceInLists = presencePeekAllowed(options.modules)
  if (context.presenceInLists && !enabledFeatures.has('presence')) {
    sink.report({
      code: 'preset/presence-peek-needs-feature',
      message: `preset: the "${PRESENCE_MODULE}" entry sets peek: true while the feature "presence" is off, so nothing is routed for it – add "presence" to features, or remove peek from the entry`,
    })
  }
  context.redirectsEnabled = enabledFeatures.has('redirects')
  context.deliveryEnabled = enabledFeatures.has('delivery')
  context.revisionsRecorded = enabledFeatures.has('revisions')
  context.trashEnabled = enabledFeatures.has('trash')
  context.workflowEnabled = enabledFeatures.has('workflow')
  context.workingCopies = workingCopiesOf(options.modules)
  context.migrateOnRestore = options.migrateOnRestore !== false && enabledFeatures.has('migrations')
  if (options.migrateOnRestore === true && !(enabledFeatures.has('migrations') && enabledFeatures.has('revisions'))) {
    sink.warn({
      code: 'preset/migrate-on-restore-unused',
      message:
        'preset: migrateOnRestore is set without both features "migrations" and "revisions", so no restore pipeline runs migrations.upgrade',
      hint: 'add "migrations" and "revisions" to features, or remove migrateOnRestore',
    })
  }
  const auditSwitches = auditSwitchesOf(options.audit, enabledFeatures, sink)
  context.auditChanges = auditSwitches.recordChanges
  context.auditTransferFailures = auditSwitches.recordTransferFailures
  context.replicationEnabled = enabledFeatures.has('replication')
  context.migrationsEnabled = enabledFeatures.has('migrations')
  context.mediaTrash = mediaTrashEnabled(options.modules)
  context.mediaReplace = mediaReplaceEnabled(options.modules)
  context.mediaStrip = mediaStripEnabled(options.modules)
  context.unlimitedLogin = options.unlimitedLogin === true
  context.idleSession = idleSessionEnabled(options.modules)

  if (!('pages' in collections)) {
    for (const feature of PAGE_REQUIRING_FEATURES) {
      if (enabledFeatures.has(feature)) {
        sink.report({
          code: 'preset/feature-requires-pages',
          message: `preset: feature "${feature}" requires a "pages" collection`,
        })
      }
    }
  }

  let pipelines: Record<string, PresetEntry[]> = basePipelines(context, collections)
  const composablePipelineNames = new Set<string>([
    ...staticPipelineNames,
    ...RELAY_CANDIDATE_PIPELINES,
    ...Object.keys(collections).map(typeStatusPipeline),
  ])
  for (const [name, model] of Object.entries(collections)) {
    if (!isGenericCollection(name)) continue
    const generated = collectionPipelines(
      name,
      model,
      options.collectionsUi?.[name],
      customFields[name],
      htmlFields[name],
    )
    for (const pipeline of Object.values(generated)) composablePipelineNames.add(pipeline.name)
    composablePipelineNames.add(dependentsPipelineName(name))
    if (isRoutedCollection(name, model)) {
      const routed = routedPipelineNames(name)
      for (const pipeline of [
        routed.publish,
        routed.unpublish,
        routed.publishStatus,
        routed.referrers,
        routed.referrersMany,
        routed.preview,
        routed.resolve,
        routed.publishAll,
        routed.rerender,
      ])
        composablePipelineNames.add(pipeline)
    }
    try {
      pipelines = mergePipelines(pipelines, pipelinesByName(generated), name, 'collection')
    } catch (err) {
      sink.report({
        code: 'preset/merge-collision',
        pipeline: name,
        message: err instanceof Error ? err.message : String(err),
      })
    }
    const presenceNames = presencePipelineNames(name)
    composablePipelineNames.add(presenceNames.touch)
    composablePipelineNames.add(presenceNames.leave)
    composablePipelineNames.add(presenceNames.peek)
    if (model.kind === 'multi') {
      composablePipelineNames.add(workflowPipelineNames(name).missed)
      const names = revisionPipelineNames(name)
      composablePipelineNames.add(names.revisions)
      composablePipelineNames.add(names.revision)
      composablePipelineNames.add(names.labelRevision)
      composablePipelineNames.add(names.restoreRevision)
      const copyNames = workingCopyPipelineNames(name)
      for (const pipeline of [copyNames.read, copyNames.save, copyNames.apply, copyNames.discard, copyNames.list])
        composablePipelineNames.add(pipeline)
      const trashNames = trashPipelineNames(name)
      for (const pipeline of [
        trashNames.list,
        trashNames.restore,
        trashNames.restoreTranslation,
        trashNames.purge,
        trashNames.empty,
      ])
        composablePipelineNames.add(pipeline)
    }
  }

  for (const { start } of bulkActions({
    features: options.features,
    collections,
    modules: options.modules,
    ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
  }))
    composablePipelineNames.add(start)

  if (enabledFeatures.has('trash')) {
    if (trashedCollections(collections).length === 0) {
      sink.report({
        code: 'preset/trash-without-collection',
        message: 'preset: feature "trash" needs a multi collection whose deleted documents it can keep',
      })
    }
    if (!contentTrashConfigured(options.modules)) {
      sink.report({
        code: 'preset/trash-needs-retention',
        message: `preset: feature "trash" needs "trashRetentionDays" in the config of module "${CONTENT_DEFAULT_MODULE}" – use presetModuleConfig()`,
      })
    }
  } else if (contentTrashConfigured(options.modules)) {
    sink.warn({
      code: 'preset/trash-retention-without-feature',
      message: `preset: module "${CONTENT_DEFAULT_MODULE}" has "trashRetentionDays" but feature "trash" is not enabled, so deleting still removes for good and nothing reads the trash`,
      hint: 'add "trash" to features, or build the list with presetModuleConfig()',
    })
  }

  for (const finding of workingCopyFindings(context, enabledFeatures.has('revisions'))) sink.report(finding)

  const featureTriggers: TriggerConfig[] = []
  for (const feature of featureOrder) {
    const module = featureFactories[feature](context)
    if (enabledFeatures.has(feature)) {
      let missingModule = false
      for (const use of module.modules) {
        if (!configuredModules.has(use)) {
          sink.report(
            feature === RATELIMIT_FEATURE
              ? {
                  code: 'preset/missing-ratelimit',
                  message: `preset: every instance needs module "${use}" – it limits sign-ins and password checks per address and per account – use presetModuleConfig()`,
                }
              : {
                  code: feature === 'workflow' ? 'preset/workflow-module-missing' : 'preset/feature-requires-module',
                  message: `preset: feature "${feature}" requires module "${use}"${feature === 'workflow' ? ' – use presetModuleConfig()' : ''}`,
                },
          )
          missingModule = true
        }
      }
      if (missingModule) continue
      try {
        pipelines = mergePipelines(pipelines, module.pipelines, feature)
      } catch (err) {
        sink.report({ code: 'preset/merge-collision', message: err instanceof Error ? err.message : String(err) })
      }
      try {
        pipelines = applyFeaturePatches(pipelines, feature, module.patches, enabledFeatures)
      } catch (err) {
        sink.report({ code: 'preset/feature-patch', message: err instanceof Error ? err.message : String(err) })
      }
      if (module.derive) {
        try {
          pipelines = mergePipelines(pipelines, module.derive(pipelines), feature)
        } catch (err) {
          sink.report({ code: 'preset/merge-collision', message: err instanceof Error ? err.message : String(err) })
        }
      }
      featureTriggers.push(...(module.triggers ?? []))
    } else {
      for (const use of module.modules) {
        if (configuredModules.has(use) && feature !== 'eventsQueue') {
          sink.warn({
            code: 'preset/module-without-feature',
            message: `preset: module "${use}" is configured but feature "${feature}" is not enabled, so its pipelines and steps are not wired`,
            hint: `add "${feature}" to features, or remove the module`,
          })
        }
      }
    }
  }

  for (const patch of options.patches ?? []) {
    try {
      pipelines = applyFeaturePatches(pipelines, 'patches', [patch], enabledFeatures, 'option "patches"')
    } catch (err) {
      sink.report({
        code: 'preset/patch',
        pipeline: patch.pipeline,
        message: err instanceof Error ? err.message : String(err),
      })
    }
  }

  pipelines = withSinglesFallingBack(
    pipelines,
    options.singlesWithFallback ?? [],
    collections,
    { collectionsUi: options.collectionsUi, excluded: new Set(options.exclude) },
    sink,
  )
  pipelines = withLiveWritesJudged(pipelines, {
    collections,
    collectionsUi: options.collectionsUi,
    modules: options.modules,
  })

  const definitions =
    enabledFeatures.has('workflow') && configuredModules.has(WORKFLOW_MODULE)
      ? checkWorkflow(options.modules, collections, options.collectionsUi, sink)
      : {}
  if (enabledFeatures.has('delivery') && definitions !== undefined) {
    for (const finding of deliveryLiveFindings(options.modules, definitions, collections, options.collectionsUi))
      sink.report(finding)
  }

  const hiddenBlockOptions = {
    collections,
    ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
  }
  pipelines = withUndeclaredDropped(withHiddenBlocksOmitted(pipelines, hiddenBlockOptions), hiddenBlockOptions)

  const folded: Record<string, PresetEntry[]> = {}
  for (const [name, composed] of Object.entries(pipelines)) {
    const entries = placeIndexStepsLast(composed)
    let withEmitPlaced = entries
    if (enabledFeatures.has('eventsQueue')) {
      try {
        withEmitPlaced = foldTrailingEmit(name, entries)
      } catch (err) {
        sink.report({
          code: 'preset/fold-emit-multiple-groups',
          pipeline: name,
          message: err instanceof Error ? err.message : String(err),
        })
      }
    }
    folded[name] = appendRelay(withEmitPlaced)
  }
  const fieldCuts = fieldCutSteps(collections)
  pipelines = Object.fromEntries(
    Object.entries(folded).map(([name, entries]) => {
      const step = fieldCuts[name]
      return [name, withFieldGrantsKept(step === undefined ? entries : appendFieldCut(entries, step))]
    }),
  )

  const groupedSignatures = new Map<string, GroupSignature>()
  const relayedPipelines = new Set<string>()
  for (const [name, entries] of Object.entries(pipelines)) {
    for (const entry of entries) {
      if (!isAtomicGroup(entry)) continue
      const signature = groupSignatureOf(entry)
      if (signature !== undefined) groupedSignatures.set(name, signature)
    }
    if (pipelineSteps(entries).includes('events.relay')) relayedPipelines.add(name)
  }

  if (enabledFeatures.has('redirects')) {
    const validateModule = options.modules.find((entry) => entry.use === VALIDATE_JSONSCHEMA_MODULE)
    if (validateModule === undefined) {
      sink.report({
        code: 'preset/redirects-needs-module',
        message: `preset: feature "redirects" needs module "${VALIDATE_JSONSCHEMA_MODULE}" with schema "redirects.rules" – use presetSchemas()`,
      })
    } else if (!hasRedirectsRulesSchema(effectiveModuleConfig(validateModule))) {
      sink.report({
        code: 'preset/redirects-needs-schema',
        message:
          'preset: feature "redirects" needs schema "redirects.rules" in validate-jsonschema config – use presetSchemas()',
      })
    }
  }

  if (enabledFeatures.has('references')) {
    const missing = missingReferenceSchemas(options.modules, collections, options.fieldTypes, options.collectionsUi)
    if (missing.length > 0) {
      sink.warn({
        code: 'preset/references-needs-schemas',
        message:
          `preset: feature "references" needs ${missing.length === 1 ? 'schema' : 'schemas'} ${missing.map((key) => `"${key}"`).join(', ')} in references-default config, as validate-jsonschema has them` +
          ' – without them a file or page used only inside a content block or a field marked with x-kestrel-ref is not indexed and can be deleted',
        hint: "set schemas: referenceSchemas({ features, collections, collectionsUi, fieldTypes }) on the entry, with the options validate-jsonschema's presetSchemas() gets, or build the list with presetModuleConfig()",
      })
    }
  }

  if (enabledFeatures.has('inbox')) {
    const inboxEntry = options.modules.find((entry) => entry.use === INBOX_MODULE)
    const configured: unknown = inboxEntry === undefined ? undefined : effectiveModuleConfig(inboxEntry)
    const allowed =
      typeof configured === 'object' && configured !== null && 'types' in configured && Array.isArray(configured.types)
        ? configured.types
        : []
    const missingTypes =
      inboxEntry === undefined
        ? []
        : inboxTypes(options.modules, options.features).filter((type) => !allowed.includes(type))
    if (missingTypes.length > 0) {
      sink.report({
        code: 'preset/inbox-needs-types',
        message:
          `preset: feature "inbox" needs ${missingTypes.length === 1 ? 'type' : 'types'} ${missingTypes.map((type) => `"${type}"`).join(', ')} in the types of the "${INBOX_MODULE}" entry –` +
          ' the pipelines the feature wires deliver them, and a type outside types fails the boot; set types: inboxTypes(modules) (#kestrel/pipelines) on the entry, or build the list with presetModuleConfig()',
      })
    }
  }

  if (enabledFeatures.has('references')) {
    for (const [use, label] of [
      [VALIDATE_JSONSCHEMA_MODULE, 'validate-jsonschema'],
      [REFERENCES_MODULE, 'references-default'],
    ] as const) {
      const entry = options.modules.find((candidate) => candidate.use === use)
      if (entry === undefined) continue
      const unmarked = unmarkedMountPages(collections, schemasOf(effectiveModuleConfig(entry)) ?? {})
      if (unmarked.length === 0) continue
      sink.warn({
        code: 'preset/mounts-unmarked',
        message:
          `preset: schema "settings.mounts" in ${label} config lacks "x-kestrel-ref": "pages" on ${unmarked.map((name) => `"${name}"`).join(', ')}` +
          ' – the mount pages are not indexed as references, and deleting one is refused without naming the settings',
        hint: 'use presetSchemas() and referenceSchemas(), or add "x-kestrel-ref": "pages" to each property',
      })
    }
  }

  if (!configuredModules.has(EVENTS_BUS_MODULE)) {
    sink.report({
      code: 'preset/missing-event-bus',
      message: `preset: every instance needs module "${EVENTS_BUS_MODULE}" – it provides events@1 – use presetModuleConfig()`,
    })
  }
  const deliveryModules = [EVENTS_QUEUE_MODULE, EVENTS_DIRECT_MODULE].filter((use) => configuredModules.has(use))
  if (deliveryModules.length !== 1) {
    sink.report({
      code: 'preset/event-delivery-count',
      message: `preset: configure exactly one event delivery module, "${EVENTS_QUEUE_MODULE}" or "${EVENTS_DIRECT_MODULE}" – found ${
        deliveryModules.length === 0 ? 'none' : deliveryModules.map((use) => `"${use}"`).join(' and ')
      }`,
    })
  }
  if (!enabledFeatures.has('eventsQueue') && configuredModules.has(EVENTS_QUEUE_MODULE)) {
    sink.report({
      code: 'preset/event-queue-feature-off',
      message: `preset: module "${EVENTS_QUEUE_MODULE}" is configured but feature "eventsQueue" is not enabled – use presetModuleConfig()`,
    })
  }
  if (enabledFeatures.has('delivery')) {
    const render = configuredRenderMode(options.modules)
    if (enabledFeatures.has('eventsQueue') && render !== 'events') {
      sink.report({
        code: 'preset/render-mode-needs-events',
        message: `preset: module "${DELIVERY_STATIC_MODULE}" needs dependencies.render "events" with the "eventsQueue" feature – re-renders run as queue jobs; use presetModuleConfig()`,
      })
    }
    if (!enabledFeatures.has('eventsQueue') && render === 'events') {
      sink.report({
        code: 'preset/render-mode-needs-queue',
        message: `preset: module "${DELIVERY_STATIC_MODULE}" has dependencies.render "events", which needs the "eventsQueue" feature – use "background", or presetModuleConfig()`,
      })
    }
  }

  let triggers: TriggerConfig[] = canonicalTriggers
    .filter((entry) => entry.feature === undefined || enabledFeatures.has(entry.feature))
    .filter((entry) => entry.pages !== true || 'pages' in collections)
    .filter(
      (entry) =>
        entry.parent !== true ||
        (collections.pages !== undefined && parentFieldOf('pages', collections.pages) !== undefined),
    )
    .filter((entry) => entry.mediaTrash !== true || context.mediaTrash === true)
    .filter((entry) => entry.mediaReplace !== true || context.mediaReplace === true)
    .filter((entry) => entry.mediaStrip !== true || context.mediaStrip === true)
    .filter((entry) => entry.idleSession !== true || context.idleSession === true)
    .map((entry) => entry.trigger)
  triggers = [...insertCollectionTriggers(triggers, collections, options.collectionsUi), ...featureTriggers]

  const overrideNames = new Set(Object.keys(options.overrides ?? {}))
  const excludeNames = new Set<string>(options.exclude ?? [])
  for (const name of excludeNames) {
    if (overrideNames.has(name)) {
      sink.report({
        code: 'preset/override-and-exclude',
        pipeline: name,
        message: `preset: pipeline "${name}" is both overridden and excluded`,
      })
    }
  }

  for (const name of new Set((options.patches ?? []).map((patch) => patch.pipeline))) {
    if (overrideNames.has(name) || excludeNames.has(name)) {
      const how = overrideNames.has(name) ? 'overridden, and the override replaces the whole step list' : 'excluded'
      sink.warn({
        code: 'preset/patch-replaced',
        pipeline: name,
        message: `preset: patches for pipeline "${name}" have no effect, because it is ${how}`,
        hint: 'remove the patches of this pipeline',
      })
    }
  }

  const cronPipelineNames = new Set(triggers.filter((trigger) => 'cron' in trigger).map((trigger) => trigger.pipeline))
  const cronPipelineFeatures = new Map(
    canonicalTriggers
      .filter((entry) => 'cron' in entry.trigger)
      .map((entry) => [entry.trigger.pipeline, entry.feature]),
  )
  const validSchedules: Array<[string, string]> = []
  for (const [name, cron] of Object.entries(options.schedules ?? {})) {
    if (cron === undefined) continue
    if (!cronPipelineNames.has(name)) {
      const hint = CONDITIONAL_CRON_HINTS[name]
      if (hint !== undefined) {
        sink.report({
          code: 'preset/schedule-conditional',
          pipeline: name,
          message: `preset: schedule for pipeline "${name}" – ${hint}`,
        })
        continue
      }
      const gatingFeature = cronPipelineFeatures.get(name)
      if (gatingFeature !== undefined) {
        sink.report({
          code: 'preset/schedule-feature-off',
          pipeline: name,
          message: `preset: schedule for pipeline "${name}" – feature "${gatingFeature}" is not enabled`,
        })
        continue
      }
      sink.report({
        code: 'preset/schedule-unknown-pipeline',
        pipeline: name,
        message: `preset: schedule for unknown cron pipeline "${name}"`,
      })
      continue
    }
    if (excludeNames.has(name)) {
      sink.report({
        code: 'preset/schedule-excluded',
        pipeline: name,
        message: `preset: pipeline "${name}" is both excluded and rescheduled`,
      })
      continue
    }
    validSchedules.push([name, cron])
  }

  const rerendering = new Set([...dependentsPipelineNames(collections), REDIRECTS_REQUEUE_PIPELINE])
  const watchedEvents = new Set(
    enabledFeatures.has('delivery')
      ? triggers.flatMap((trigger) => ('event' in trigger && rerendering.has(trigger.pipeline) ? [trigger.event] : []))
      : [],
  )
  const emitsBefore = new Map(
    Object.entries(pipelines).map(([name, entries]) => [
      name,
      emitsOf(entries).filter((event) => watchedEvents.has(event)),
    ]),
  )

  const lastWriteWins = new Set<string>(options.lastWriteWins ?? [])
  const servedPipelines = servedBy(triggers)
  const written = guardedWriteTargets({ ...pipelines, ...options.overrides })
  for (const name of lastWriteWins) {
    if (!written.has(name))
      sink.report({
        code: 'preset/last-write-wins-unknown',
        message: `preset: lastWriteWins names "${name}", which no pipeline writes – remove it, or check the name of the collection`,
      })
  }
  pipelines = withPreconditions(pipelines, lastWriteWins, servedPipelines)
  const composedPipelines = pipelines
  const overrides: Partial<Record<string, readonly PresetEntry[]>> = options.overrides ?? {}
  const nextPipelines: Record<string, PresetEntry[]> = { ...pipelines }
  for (const [name, steps] of Object.entries(overrides)) {
    if (steps === undefined) continue
    if (!(name in nextPipelines)) {
      sink.report({
        code: 'preset/override-unknown-pipeline',
        pipeline: name,
        message: `preset: override for unknown pipeline "${name}"${notComposedNote(name)}`,
      })
      continue
    }
    nextPipelines[name] = [...steps]
  }
  pipelines = Object.fromEntries(
    Object.entries(nextPipelines).map(([name, entries]) => [
      name,
      ROLELESS_PIPELINES.has(name) ? entries : withRoleRequired(entries),
    ]),
  )

  for (const name of Object.keys(overrides)) {
    const entries = pipelines[name]
    if (entries === undefined) continue
    const kept = new Set(emitsOf(entries))
    const dropped = (emitsBefore.get(name) ?? []).find((event) => !kept.has(event))
    if (dropped !== undefined) {
      sink.report({
        code: 'preset/override-drops-watched-emit',
        pipeline: name,
        message: `preset: override for "${name}" drops "events.emit:${dropped}" – the pages a change by it concerns would never be re-rendered; keep the emit, or exclude the pipeline and define your own`,
      })
    }
  }

  for (const [name, signature] of groupedSignatures) {
    const entries = pipelines[name]
    if (entries === undefined) continue
    const stillGrouped = entries.some((entry) => {
      if (!isAtomicGroup(entry)) return false
      const overridden = groupSignatureOf(entry)
      if (overridden === undefined) return false
      return signature.target !== undefined
        ? overridden.target === signature.target
        : overridden.step === signature.step
    })
    if (!stillGrouped) {
      sink.report({
        code: 'preset/override-drops-atomic-group',
        pipeline: name,
        message: `preset: override for "${name}" drops the atomic group around "${signature.step}" – wrap the write steps in { atomic: [...] } or exclude the pipeline`,
      })
    }
  }

  for (const name of relayedPipelines) {
    const entries = pipelines[name]
    if (entries === undefined) continue
    const relayIndex = entries.findIndex((entry) => !isAtomicGroup(entry) && entry === 'events.relay')
    if (relayIndex === -1) {
      sink.report({
        code: 'preset/override-drops-relay',
        pipeline: name,
        message: `preset: override for "${name}" drops "events.relay" – append it after the pipeline's events.emit: step, or exclude the pipeline and define your own`,
      })
      continue
    }
    const emitIndex = emitEntryIndex(entries)
    if (emitIndex === -1) continue
    if (relayIndex <= emitIndex) {
      sink.report({
        code: 'preset/override-relay-before-emit',
        pipeline: name,
        message: `preset: override for "${name}" places "events.relay" before the entry carrying its events.emit: step – a relay reported before the emit runs answers "done" before delivery starts; move it after that entry`,
      })
    }
  }

  for (const name of Object.keys(overrides)) {
    for (const { collection, expected } of unjudgedWrites(pipelines[name] ?? [], {
      collections,
      collectionsUi: options.collectionsUi,
      modules: options.modules,
    })) {
      sink.report({
        code: 'preset/live-write-not-judged',
        pipeline: name,
        message: `preset: override for "${name}" writes "${collection}" without "content.complete:${collection}" before the write – an empty required field goes live unnoticed. Fix: run "${expected}" directly before the write, in its atomic group`,
      })
    }
  }

  const adminSchemaModel = pipelines.adminSchemaModel
  if (adminSchemaModel !== undefined && !pipelineSteps(adminSchemaModel).includes('authz.describePipelineAccess')) {
    sink.report({
      code: 'preset/override-drops-schema-access',
      pipeline: 'adminSchemaModel',
      message:
        'preset: override for "adminSchemaModel" drops "authz.describePipelineAccess" – the admin reads the caller\'s pipeline access from it',
    })
  }

  const setMediaFraming = pipelines.setMediaFraming
  if (setMediaFraming !== undefined) {
    const steps = pipelineSteps(setMediaFraming)
    const stored = steps.indexOf('images.setFraming')
    if (stored === -1 || !steps.slice(stored + 1).includes('images.generate')) {
      sink.report({
        code: 'preset/set-media-framing-renders',
        pipeline: 'setMediaFraming',
        message:
          'preset: override for "setMediaFraming" must run "images.generate" after "images.setFraming" – the re-cut variants would wait for the repair pass',
      })
    }
  }
  for (const [name, entries] of Object.entries(pipelines)) {
    if (name === 'planImageVariants' || !emitsOf(entries).includes('images.planned')) continue
    sink.report({
      code: 'preset/images-planned-emitter',
      pipeline: name,
      message: `preset: override for "${name}" emits "images.planned" – only "planImageVariants" raises it`,
    })
  }

  const generateImageVariants = pipelines.generateImageVariants
  if (enabledFeatures.has('eventsQueue')) {
    const planImageVariants = pipelines.planImageVariants
    if (planImageVariants !== undefined) {
      const steps = pipelineSteps(planImageVariants)
      if (steps[0] !== 'images.plan' || steps[1] !== 'events.emit:images.planned') {
        sink.report({
          code: 'preset/plan-image-variants-shape',
          pipeline: 'planImageVariants',
          message:
            'preset: override for "planImageVariants" must run "images.plan" and emit "images.planned" – items would stay unavailable until the repair pass',
        })
      }
    }
    if (generateImageVariants !== undefined && pipelineSteps(generateImageVariants).includes('images.plan')) {
      sink.report({
        code: 'preset/generate-image-variants-places-inline',
        pipeline: 'generateImageVariants',
        message: 'preset: override for "generateImageVariants" must not place – placing runs in the main lane',
      })
    }
    if (
      generateImageVariants !== undefined &&
      enabledFeatures.has('images') &&
      configuredModules.has(EVENTS_QUEUE_MODULE) &&
      !excludeNames.has('generateImageVariants')
    ) {
      const laneMembers = configuredLaneMembers(options.modules) ?? []
      if (!laneMembers.includes('generateImageVariants')) {
        sink.report({
          code: 'preset/generate-image-variants-lane',
          pipeline: 'generateImageVariants',
          message: `preset: module "${EVENTS_QUEUE_MODULE}" must run "generateImageVariants" in a lane of its own – a render must never block placing new items`,
        })
      }
    }
  } else if (generateImageVariants !== undefined && pipelineSteps(generateImageVariants).includes('images.plan')) {
    sink.report({
      code: 'preset/generate-image-variants-inline-plan',
      pipeline: 'generateImageVariants',
      message:
        'preset: override for "generateImageVariants" runs "images.plan" inline – placeholders are never written in the upload request',
    })
  }

  const validExcludes = (options.exclude ?? []).filter((name) => {
    if (!(name in pipelines)) {
      sink.report({
        code: 'preset/exclude-unknown-pipeline',
        pipeline: name,
        message: `preset: exclude for unknown pipeline "${name}"${notComposedNote(name)}`,
      })
      return false
    }
    return true
  })
  const excludeSet = new Set<string>(validExcludes)
  pipelines = Object.fromEntries(Object.entries(pipelines).filter(([name]) => !excludeSet.has(name)))
  triggers = triggers.filter((trigger) => !excludeSet.has(trigger.pipeline))
  if (enabledFeatures.has('references')) pipelines = withDeleteRefusals(pipelines, triggers, collections, overrideNames)

  for (const { key, pipeline } of uncheckedFieldSchemas(
    options.modules,
    collections,
    options.collectionsUi,
    composedPipelines,
    pipelines,
  )) {
    sink.report({
      code: 'preset/unchecked-field-schema',
      pipeline,
      message: `preset: module "${VALIDATE_JSONSCHEMA_MODULE}" has a schema for "${key}", but pipeline "${pipeline}" never runs "validate.check:${key}" – the field is saved unchecked; when the schema comes from a field type, pass the same fieldTypes to definePreset() as to presetModuleConfig(), otherwise run the step in an override of "${pipeline}"`,
    })
  }

  const bounds = fieldBoundSchemaMismatches(options.modules, collections, options.collectionsUi, options.fieldTypes)
  for (const key of bounds.missing) {
    sink.report({
      code: 'preset/field-bounds-schema',
      message: `preset: module "${VALIDATE_JSONSCHEMA_MODULE}" has no schema for "${key}", which the preset checks with "validate.check:${key}"`,
      hint: 'take the schemas from presetSchemas() or presetModuleConfig(), with the same collections, collectionsUi and fieldTypes as definePreset()',
    })
  }
  for (const key of bounds.different) {
    sink.warn({
      code: 'preset/field-bounds-schema',
      message: `preset: module "${VALIDATE_JSONSCHEMA_MODULE}" checks "${key}" with a schema other than the one the preset derives from the field, so the server checks and sanitizes the field by that schema`,
      hint: 'give the field the schema of presetSchemas() or presetModuleConfig(), called with the same collectionsUi and fieldTypes; a schema of your own has to state the bounds, links and HTML of the field itself',
    })
  }

  const contentEntry = options.modules.find((entry) => entry.use === CONTENT_DEFAULT_MODULE)
  const contentConfig: unknown = contentEntry === undefined ? undefined : effectiveModuleConfig(contentEntry)
  if (typeof contentConfig === 'object' && contentConfig !== null && !('rejectNullRequired' in contentConfig)) {
    sink.warn({
      code: 'preset/content-null-required',
      message: `preset: the "${CONTENT_DEFAULT_MODULE}" entry does not set rejectNullRequired, so emptying a required field without languages in a draft is refused with 400`,
      hint: 'set rejectNullRequired: false in its config',
    })
  }

  const migrationsEntry = options.modules.find((entry) => entry.use === MIGRATIONS_MODULE)
  const migrationsConfig: unknown = migrationsEntry === undefined ? undefined : effectiveModuleConfig(migrationsEntry)
  if (typeof migrationsConfig === 'object' && migrationsConfig !== null) {
    const derived = migrationLiveWhen(
      collections,
      options.collectionsUi,
      definitions === undefined ? {} : workflowLiveValues(definitions),
    )
    const own: unknown = 'liveWhen' in migrationsConfig ? migrationsConfig.liveWhen : undefined
    const named = typeof own === 'object' && own !== null ? Object.keys(own) : undefined
    const missing = Object.fromEntries(
      Object.entries(derived).filter(([name]) => named !== undefined && !named.includes(name)),
    )
    const left = 'so a content migration can leave a required field of a live entry empty'
    if (named === undefined) {
      sink.warn({
        code: 'preset/migrations-live-when',
        message: `preset: the "${MIGRATIONS_MODULE}" entry has no liveWhen, ${left}`,
        hint: `add liveWhen: ${JSON.stringify(derived)} to its config`,
      })
    } else if (named.length > 0 && Object.keys(missing).length > 0) {
      sink.warn({
        code: 'preset/migrations-live-when',
        message: `preset: the "${MIGRATIONS_MODULE}" entry has no liveWhen for ${Object.keys(missing).join(', ')}, ${left}`,
        hint: `add ${JSON.stringify(missing)} to its liveWhen`,
      })
    }
  }

  for (const key of requiredNotJudged(options.modules, collections, options.collectionsUi, options.fieldTypes ?? {})) {
    sink.warn({
      code: 'preset/required-not-judged',
      message: `preset: the schema of "${key}" has a "required" member that no "x-kestrel-filled" names, so an empty required place inside this field goes live unnoticed`,
      hint: 'add x-kestrel-filled beside required',
    })
  }

  if (enabledFeatures.has('references')) {
    for (const key of referenceAcceptMismatches(options.modules, collections, options.collectionsUi)) {
      sink.warn({
        code: 'preset/references-needs-accept',
        message: `preset: module "${REFERENCES_MODULE}" lists other media types for "${key}" than its collectionsUi override accepts, or none, so the server holds that field to the list in the entry`,
        hint: 'set accept: referenceAccept({ collections, collectionsUi }) on the entry, or build the list with presetModuleConfig()',
      })
    }
  }

  for (const key of dateRangeSchemaMismatches(
    options.modules,
    collections,
    options.fieldTypes ?? {},
    options.collectionsUi,
  )) {
    sink.report({
      code: 'preset/date-range-schema',
      message: `preset: module "${VALIDATE_JSONSCHEMA_MODULE}" checks the date range field "${key}" with a schema for another mode or required setting than the preset derives – pass the same collectionsUi and fieldTypes to definePreset() as to presetSchemas() or presetModuleConfig()`,
    })
  }

  if (enabledFeatures.has('delivery')) {
    const emitted = emittedEvents(pipelines, options.modules)
    const dependents = new Set(dependentsPipelineNames(collections))
    const restored = new Set(
      allRestoredPublishTriggers(collections).map((trigger) => `${trigger.event} ${trigger.pipeline}`),
    )
    const needsEmitter = (trigger: { event: string; pipeline: string }): boolean =>
      dependents.has(trigger.pipeline) || restored.has(`${trigger.event} ${trigger.pipeline}`)
    triggers = triggers.filter(
      (trigger) => !('event' in trigger) || !needsEmitter(trigger) || emitted.has(trigger.event),
    )
  }

  const lanes =
    configuredLanes(options.modules) ??
    (configuredModules.has(EVENTS_QUEUE_MODULE) ? new Map<string, string[]>() : undefined)
  if (lanes !== undefined) {
    for (const [lane, members] of lanes) {
      for (const name of members) {
        if (!composablePipelineNames.has(name) || Object.hasOwn(pipelines, name)) continue
        sink.report({
          code: 'preset/lane-pipeline-unknown',
          pipeline: name,
          message: `preset: module "${EVENTS_QUEUE_MODULE}" runs pipeline "${name}" in lane "${lane}", which the preset does not compose${notComposedNote(name)} – remove it from lanes too, or keep the pipeline`,
        })
      }
    }
    if (context.mediaReplace === true) validateReplaceVariantLane(lanes, new Set(Object.keys(pipelines)), sink)
    const laned = [REPUBLISH_OUTPUT_PIPELINE, REFRESH_LLMS_PIPELINE, REFRESH_SEARCH_PIPELINE]
    const renders = laned.filter((name) => Object.hasOwn(pipelines, name))
    const laneOf = (name: string): string | undefined => [...lanes].find(([, members]) => members.includes(name))?.[0]
    const renderLanes = new Set(renders.map(laneOf))
    const [renderLane] = renderLanes
    const shared = renderLane !== undefined && (lanes.get(renderLane) ?? []).some((name) => !laned.includes(name))
    if (renders.length > 0 && (renderLanes.size !== 1 || renderLane === undefined || shared)) {
      sink.report({
        code: 'preset/page-renders-lane',
        message: `preset: module "${EVENTS_QUEUE_MODULE}" must run "${REPUBLISH_OUTPUT_PIPELINE}" and "${REFRESH_LLMS_PIPELINE}"${Object.hasOwn(pipelines, REFRESH_SEARCH_PIPELINE) ? ` and "${REFRESH_SEARCH_PIPELINE}"` : ''} together in a lane of their own – re-renders must never delay other queued work, and the export must follow them`,
      })
    }
    if (Object.hasOwn(pipelines, REFRESH_INDEXES_PIPELINE)) {
      const indexLane = laneOf(REFRESH_INDEXES_PIPELINE)
      const alone =
        indexLane !== undefined && (lanes.get(indexLane) ?? []).every((name) => name === REFRESH_INDEXES_PIPELINE)
      if (!alone) {
        sink.report({
          code: 'preset/index-exports-lane',
          pipeline: REFRESH_INDEXES_PIPELINE,
          message: `preset: module "${EVENTS_QUEUE_MODULE}" must run "${REFRESH_INDEXES_PIPELINE}" in a lane of its own – sitemap.xml, robots.txt and llms.txt must never wait for a re-render backlog or other queued work`,
        })
      }
    }
    if (Object.hasOwn(pipelines, REFRESH_DATA_PIPELINE)) {
      const dataLane = laneOf(REFRESH_DATA_PIPELINE)
      if (dataLane === undefined || (lanes.get(dataLane) ?? []).some((name) => name !== REFRESH_DATA_PIPELINE)) {
        sink.report({
          code: 'preset/data-exports-lane',
          pipeline: REFRESH_DATA_PIPELINE,
          message: `preset: module "${EVENTS_QUEUE_MODULE}" runs "${REFRESH_DATA_PIPELINE}" together with other work, so a large collection would hold up sitemap.xml and the re-renders, or wait behind them (fix: give it a lane of its own, as lanesFor(features, { data: true }) does)`,
        })
      }
    }
  }

  if (searchConfigured(options.modules) && !enabledFeatures.has('delivery')) {
    sink.report({
      code: 'preset/search-without-delivery',
      message:
        'preset: delivery-static has "search.enabled" but feature "delivery" is not enabled – nothing writes or serves the search index',
    })
  }

  const delayMap = configuredDelayMap(options.modules)
  if (configuredModules.has(EVENTS_QUEUE_MODULE) && delayMap !== undefined) {
    const wrong = Object.entries(
      delaysFor([...enabledFeatures], {
        search: searchConfigured(options.modules),
        data: dataConfigured(options.modules),
        pages: 'pages' in collections,
      }),
    )
      .filter(([name]) => Object.hasOwn(pipelines, name))
      .map(([name, expected]): { name: string; expected: number; actual: unknown } => ({
        name,
        expected,
        actual: delayMap[name],
      }))
      .filter((entry) => entry.actual !== entry.expected)
    const first = wrong[0]
    if (first !== undefined) {
      const missing = wrong.filter((entry) => entry.actual === undefined).map((entry) => `"${entry.name}"`)
      const held = wrong
        .filter((entry) => entry.actual !== undefined)
        .map((entry) => `holds back pipeline "${entry.name}" for ${String(entry.actual)} ms`)
      const left =
        missing.length === 0
          ? []
          : [`leaves out ${missing.length === 1 ? 'pipeline' : 'pipelines'} ${missing.join(' and ')}`]
      const fixed = wrong.map((entry) => `"${entry.name}" at ${String(entry.expected)} ms`).join(' and ')
      sink.report({
        code: 'preset/index-export-delays',
        pipeline: first.name,
        message: `preset: module "${EVENTS_QUEUE_MODULE}" ${[...held, ...left].join(' and ')} in delayMs, but the preset fixes ${fixed} – spread delaysFor(features) into delayMs and add your own pipelines after it: { ...delaysFor(features), myPipeline: 5000 }`,
      })
    }
  }
  const indexesDelay = configuredIndexesDelay(options.modules)
  if (
    enabledFeatures.has('delivery') &&
    configuredRenderMode(options.modules) === 'background' &&
    indexesDelay !== undefined &&
    indexesDelay !== INDEX_EXPORT_DELAYS.background
  ) {
    sink.report({
      code: 'preset/index-export-delays',
      message: `preset: module "${DELIVERY_STATIC_MODULE}" holds back the index export for ${textOf(indexesDelay)} ms in dependencies.indexesDelayMs, but the preset fixes that delay at ${String(INDEX_EXPORT_DELAYS.background)} ms – leave indexesDelayMs out, or set it to ${String(INDEX_EXPORT_DELAYS.background)}`,
    })
  }

  if (configuredModules.has(EVENTS_QUEUE_MODULE)) {
    for (const name of configuredDelays(options.modules)) {
      if (!composablePipelineNames.has(name) || Object.hasOwn(pipelines, name)) continue
      sink.report({
        code: 'preset/delay-pipeline-unknown',
        pipeline: name,
        message: `preset: module "${EVENTS_QUEUE_MODULE}" holds back pipeline "${name}" in delayMs, which the preset does not compose – remove it from delayMs too, or keep the pipeline`,
      })
    }
  }

  const configuredRelay = configuredRelayPipelines(options.modules)
  if (configuredRelay !== undefined) {
    for (const name of configuredRelay) {
      if (!composablePipelineNames.has(name)) continue
      if (!Object.hasOwn(pipelines, name)) {
        sink.report({
          code: 'preset/relay-pipeline-unknown',
          pipeline: name,
          message: `preset: module "${EVENTS_QUEUE_MODULE}" is configured to relay pipeline "${name}", which the preset does not compose – exclude it from relayPipelines too, or keep the pipeline`,
        })
      }
    }
  }

  triggers = triggers.map((trigger) => {
    if (!('cron' in trigger)) return trigger
    const found = validSchedules.find(([name]) => name === trigger.pipeline)
    return found === undefined ? trigger : { ...trigger, cron: found[1] }
  })

  const dropGuards: Partial<Record<string, Readonly<Record<string, string>>>> = options.dropGuards ?? {}
  const droppedGuards = droppedSteps(composedPipelines, pipelines, Object.keys(overrides), isGuardStep)
  for (const [name, steps] of droppedGuards) {
    const overridden = pipelines[name] ?? []
    for (const step of steps) {
      const message = dropsGuardMessage(name, step, overridden, dropGuards[name])
      if (message !== undefined) sink.report({ code: 'preset/override-drops-guard', pipeline: name, message })
    }
  }
  for (const [name, entries] of Object.entries(dropGuards)) {
    if (entries === undefined) continue
    if (overrides[name] === undefined || pipelines[name] === undefined) {
      sink.report({
        code: 'preset/override-drops-guard',
        pipeline: name,
        message: `preset: dropGuards names pipeline "${name}", which no override replaces – remove the entry`,
      })
      continue
    }
    const dropped = droppedGuards.get(name) ?? []
    for (const step of Object.keys(entries).filter((guard) => !dropped.includes(guard))) {
      sink.report({
        code: 'preset/override-drops-guard',
        pipeline: name,
        message: `preset: dropGuards for "${name}" names "${step}", which the override does not drop – remove the entry`,
      })
    }
  }

  for (const [name, model] of Object.entries(collections)) {
    const { get, getAny } = model.kind === 'single' ? collectionVerbs(name, model, options.collectionsUi?.[name]) : {}
    if (
      get === undefined ||
      getAny === undefined ||
      !overrideNames.has(get) ||
      overrideNames.has(getAny) ||
      pipelines[getAny] === undefined
    )
      continue
    const composed = new Set(pipelineSteps([...(composedPipelines[get] ?? []), ...pipelines[getAny]]))
    const added = [...new Set(pipelineSteps(pipelines[get] ?? []))].filter(
      (step) => !composed.has(step) && !PUBLIC_READ_STEPS.has(stepName(step)),
    )
    if (added.length === 0) continue
    sink.warn({
      code: 'preset/editor-read-not-overridden',
      pipeline: getAny,
      message: `preset: override for "${get}" adds ${added.map((step) => `"${step}"`).join(', ')}, which "${getAny}" does not run – the admin loads "${name}" from "${getAny}", and an export reads it, so both get what the override leaves out`,
      hint: `override "${getAny}" as well, without the step when it is meant for visitors only`,
    })
  }

  for (const [name, steps] of droppedSteps(composedPipelines, pipelines, Object.keys(overrides), isWriteCompanion)) {
    for (const step of steps) {
      sink.report({
        code: 'preset/override-drops-write-companion',
        pipeline: name,
        message: `preset: override for "${name}" drops "${step}" – ${WRITE_COMPANIONS[stepName(step)] ?? ''}; keep it, or exclude the pipeline and define your own`,
      })
    }
  }

  for (const [name, entries] of Object.entries(pipelines)) {
    if (!servedPipelines.has(name)) continue
    for (const step of unguardedWrites(entries, lastWriteWins)) {
      const expected = precedingExpect(step)
      const target = expected?.target ?? guardedWriteTarget(step) ?? ''
      const fix =
        expected === undefined
          ? `write "${step}?${PRECONDITION_REQUIRED}" (requirePrecondition())`
          : `put "${expected.step}" before it`
      sink.report({
        code: 'preset/write-without-precondition',
        pipeline: name,
        message: `preset: "${name}" runs "${step}" without requiring expectedUpdatedAt – a save would silently replace what another editor saved meanwhile; ${fix}, or list "${target}" in lastWriteWins`,
      })
    }
  }

  const validator = options.modules.find((entry) => entry.use === VALIDATE_JSONSCHEMA_MODULE)
  const deliveryEntry = options.modules.find((entry) => entry.use === DELIVERY_STATIC_MODULE)
  const flatPipelines = Object.fromEntries(
    Object.entries(pipelines).map(([name, entries]) => [name, pipelineSteps(entries)]),
  )
  const hiddenBlocks = hiddenBlockFindings(flatPipelines, {
    ...hiddenBlockOptions,
    ...(validator === undefined ? {} : { bodySchemas: schemasOf(effectiveModuleConfig(validator)) }),
    ...(deliveryEntry === undefined || !enabledFeatures.has('delivery')
      ? {}
      : { deliveryConfig: effectiveModuleConfig(deliveryEntry) }),
  })
  const undeclaredContent = undeclaredContentFindings(flatPipelines, hiddenBlockOptions)
  for (const problem of [...hiddenBlocks.problems, ...undeclaredContent.problems]) sink.report(problem)
  for (const warning of [...hiddenBlocks.warnings, ...undeclaredContent.warnings]) sink.warn(warning)
  for (const note of hiddenBlocks.notes) sink.note(note)
  checkPageFallback(
    Object.entries(pipelines).map(([name, steps]) => ({ name, steps })),
    collections,
    options.modules,
    sink,
  )

  checkCollectionData(
    {
      modules: options.modules,
      data: options.data,
      collections,
      collectionsUi: options.collectionsUi,
      fieldTypes: options.fieldTypes,
      workflowLive: definitions === undefined ? {} : workflowLiveValues(definitions),
      delivery: enabledFeatures.has('delivery'),
      served: Object.hasOwn(pipelines, DATA_FILE_PIPELINE),
      images: enabledFeatures.has('images'),
    },
    sink,
  )

  if (enabledFeatures.has('delivery')) checkExportPaths(options.modules, sink)

  const bulkOptions = {
    features: options.features,
    collections,
    modules: options.modules,
    ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
  }
  checkDerivedNames(
    [
      ...(enabledFeatures.has('transfer') ? transferPipelines(options.modules) : []),
      ...(enabledFeatures.has('bulk') ? bulkPipelines(bulkOptions) : []),
    ],
    sink,
  )
  checkTransfer(enabledFeatures, options.modules, pipelines, sink, overrideNames)
  checkBulk({ ...bulkOptions, pipelines }, sink)

  const pipelineDefs = Object.keys(pipelines)
    .sort()
    .map((name) => defineRawPipeline({ name, steps: pipelines[name] ?? [] }))

  return { pipelines: pipelineDefs, triggers }
}
