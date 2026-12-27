import { describe, expectTypeOf, it } from 'vitest'
import type {
  AnonymousOf,
  BrokenLink,
  BrokenReference,
  DeadEvent,
  EventDeliveryStatus,
  EventRelayStatus,
  EventsQueueStatus,
  EventsRetryAllResult,
  EventsRetryResult,
  Identity,
  ImagesJob,
  ImagesPruneResult,
  ImagesRetryFailedResult,
  ImagesStatus,
  InsightsCronTrigger,
  InsightsEventStats,
  InsightsEventTrigger,
  InsightsGroupStats,
  InsightsHttpTrigger,
  InsightsLoad,
  InsightsLoadSample,
  InsightsPipelineStats,
  InsightsRecentFailure,
  InsightsStats,
  InsightsStep,
  InsightsStepStats,
  LoginResponse,
  MediaExportReport,
  MediaFolder,
  MediaFolderDeleteResponse,
  MediaFolderRenameResponse,
  MediaItem,
  MediaReconcileReport,
  MediaRepairPublicReport,
  PublishAllReport,
  PublishStatusEntry,
  RebuildReport,
  RedirectHit,
  RedirectsDocument,
  ReplicationSnapshotResult,
  ReplicationStatus,
  RetryStaleReport,
  RevisionRestoreResponse,
  SettingsDocument,
  StaleStatus,
  User,
} from './api'

interface ExpectedMediaItem {
  alt: string | null
  available: boolean
  contentType: string
  createdAt: number
  description: string | null
  filename: string
  focus: { h: number; w: number; x: number; y: number } | null
  folder: string
  framing: {
    crops: { [key: string]: { h: number; w: number; x: number; y: number } }
    focus: { h: number; w: number; x: number; y: number } | null
    height: number | null
    ratios: {
      crop: { height: number; left: number; top: number; width: number } | null
      fits: boolean
      key: string
      manual: boolean
      sizes: string[]
    }[]
    updatedAt?: number | null
    width: number | null
  }
  height: number | null
  id: string
  path: string
  provenance: {
    at?: number
    model?: string
    origin: 'human' | 'ai' | 'mixed' | 'unknown'
    tool?: string
  }
  size: number
  textOrigin: {
    alt: ExpectedTextOrigin | null
    description: ExpectedTextOrigin | null
    title: ExpectedTextOrigin | null
  }
  title: string | null
  updatedAt: number
  variantCounts: {
    done: number
    error: number
    failed: number
    pending: number
  }
  variants: {
    bytes: number
    crop: { height: number; left: number; top: number; width: number } | null
    format: string
    height: number
    path: string
    size: string
    state: 'pending' | 'done' | 'error' | 'failed'
    width: number
  }[]
  width: number | null
}

interface ExpectedTextOrigin {
  kind: 'ai' | 'mixed'
  model: string
  tool: string
}

type ExpectedStorageReason =
  | 'storage-access-denied'
  | 'storage-credentials-rejected'
  | 'storage-credentials-expired'
  | 'storage-full'
  | 'storage-name-too-long'
  | 'storage-read-only'
  | 'storage-unreachable'
  | 'storage-missing'
  | 'storage-misconfigured'
  | 'storage-unsupported'
  | 'storage-busy'
  | 'storage-io-failed'
  | 'storage-damaged'
  | 'storage-unknown'

interface ExpectedReplicationStatus {
  generation: string | null
  lastCheckpointAt: number | null
  lastSnapshotAt: number | null
  lastSyncAt: number | null
  lineage: number
  newerGeneration:
    | {
        replicaChecked: true
        listedAt: number
        generation: string
        at: number
        origin: 'other-process' | 'placed-restore'
      }
    | { replicaChecked: true; listedAt: number; generation: null }
    | { replicaChecked: false; reason: 'listing-failed' | 'listing-slow' | 'local-start' }
  note: string | null
  notes: (
    | {
        code:
          | 'wal-lost'
          | 'earlier-loss'
          | 'files-check-failed'
          | 'empty-start'
          | 'sync-behind'
          | 'other-writer'
          | 'restore-elsewhere'
          | 'database-size'
          | 'local-start'
          | 'lock-check-failed'
          | 'lock-lost'
        text: string
      }
    | {
        code: 'write-back-failed'
        failing: boolean
        reason: ExpectedStorageReason
        shippedUntil: number | null
        since: number
        text: string
        walBytes: number
      }
    | {
        code: 'restore-prepared'
        deferred: false
        generation: string
        markerFile: string
        preparedBy: 'replication' | 'backup'
        preparedFile: string
        restoreTo: number
        text: string
      }
    | {
        code: 'restore-prepared'
        deferred: true
        markerFile: string
        preparedBy: 'replication' | 'backup'
        preparedFile: string
        text: string
      }
    | { code: 'restore-applied'; file: string; previousFile: string; replacedDatabase: true; text: string }
    | { code: 'restore-applied'; file: string; replacedDatabase: false; text: string }
    | { code: 'restore-superseded'; setAsideFile: string; text: string }
    | {
        code: 'superseded-generation'
        generation: string
        keptUntil: number | null
        sealedAt: number | null
        supersededGeneration: string
        text: string
      }
    | { code: 'restore-rejected'; preparedBy: 'replication' | 'backup'; setAsideFile: string; text: string }
    | {
        code: 'replica-unused'
        dataAt: number | null
        generation: string
        keptUntil: number
        replicaChecked: true
        text: string
      }
    | { code: 'replica-unused'; dataAt: number | null; replicaChecked: false; text: string }
  )[]
  pendingRestore: string | null
  segmentsSinceSnapshot: number
  shippedFrames: number
  walBytes: number
}

interface ExpectedReplicationSnapshotResult {
  bytes: number
  generation: string
}

interface ExpectedDeadEvent {
  id: string
  name: string
  pipeline: string
  runId: string
  attempts: number
  error: string
  failure?: { code?: string; reason?: string; runId: string; step?: string }
  reason: 'abandoned' | 'crashed' | 'failed'
  requestId?: string
  createdAt: number
  availableAt: number
}

interface ExpectedEventRelayStatus {
  status: 'done' | 'error' | 'pending' | 'queued'
  pipelines: {
    event: string
    pipeline: string
    status: 'done' | 'error' | 'pending' | 'queued'
    attempts: number
    dead: boolean
    error: string | null
  }[]
}

interface ExpectedEventDeliveryStatus {
  dead: number
  scope: 'store' | 'process'
  since: number | null
  lastDeadAt: number | null
}

interface ExpectedStaleStatus {
  stale: number
  failed: number
  rendering: number
  unknown: number
  oldestStaleAt: number | null
  abandoned: number
  exports: {
    indexes: ExpectedExportOutcome | null
    llmsFull: ExpectedLlmsOutcome | null
    search: ExpectedExportOutcome | null
    data: ExpectedExportOutcome | null
  }
  undelivered: {
    at: number
    outputs: { count: number; locale: string; type: string }[]
  } | null
  orphans: {
    at: number
    count: number
  } | null
  removals: number
  failures: { total: number; retrying: number; withoutType: number }
  withheld: {
    redirected: number
    gone: number
    redirectedFiles: 'keep' | 'remove'
  }
}

interface ExpectedExportOutcome {
  at: number
  entries: number
  error: string | null
  reason?:
    | 'storage-access-denied'
    | 'storage-credentials-rejected'
    | 'storage-credentials-expired'
    | 'storage-full'
    | 'storage-name-too-long'
    | 'storage-read-only'
    | 'storage-unreachable'
    | 'storage-missing'
    | 'storage-misconfigured'
    | 'storage-unsupported'
    | 'storage-busy'
    | 'storage-io-failed'
    | 'storage-damaged'
    | 'render-timeout'
    | 'render-failed'
    | 'render-unavailable'
    | 'render-threw'
    | 'formats-disagree'
    | 'asset-reserved'
    | 'asset-invalid'
    | 'reserved'
    | 'no-path'
    | 'value-too-large'
    | 'paths-replaced'
  skipped: boolean
}

interface ExpectedLlmsOutcome extends ExpectedExportOutcome {
  withoutText?: number
}

interface ExpectedUser {
  id: string
  username: string
  roles: string[]
  active: boolean
  createdAt: number
  _changeable: boolean
}

interface ExpectedMediaFolder {
  folder: string
  count: number
}

interface ExpectedMediaFolderRenameResponse {
  folder: string
  moved: number
  _corrected?: {
    total: number
    corrections: {
      path: string
      changes: (
        'edge-white-space' | 'control-characters' | 'unicode-form' | 'address-form' | 'shortened' | 'disallowed-markup'
      )[]
      written?: string
      removed?: string[]
      markup?: { total: number; removed: { element: string; attribute?: string; count: number }[] }
    }[]
  }
}

interface ExpectedRebuildReport {
  documents: number
  entries: number
}

interface ExpectedRetryStaleReport {
  retried: number
}

interface ExpectedMediaExportReport {
  written: number
  skipped: number
  missing: number
  conflicts: number
  variants: { written: number; skipped: number }
}

interface ExpectedImagesPruneResult {
  sizes: number
  variants: number
}

interface ExpectedImagesJob {
  cursor: string
  done: number
  error: string | null
  failed: number
  finishedAt: number | null
  id: string
  reason?: string | null
  startedAt: number
  state: 'running' | 'paused' | 'done' | 'error'
  total: number
  updatedAt: number
}

interface ExpectedImagesRetryFailedResult {
  variants: number
  media: number
  job: ImagesJob | null
}

interface ExpectedInsightsHttpTrigger {
  method: string
  path: string
  pipeline: string
}

interface ExpectedInsightsEventTrigger {
  event: string
  pipeline: string
}

interface ExpectedInsightsCronTrigger {
  expression: string
  pipeline: string
  timezone?: string
}

interface ExpectedInsightsPipelineStats {
  name: string
  count: number
  failed: number
  errors: number
  p50Ms: number
  p95Ms: number
  maxMs: number
  lastAt: number | null
}

interface ExpectedInsightsStepStats {
  pipeline: string
  step: string
  count: number
  failed: number
  errors: number
  p50Ms: number
  p95Ms: number
  maxMs: number
}

interface ExpectedInsightsEventStats {
  name: string
  count: number
  lastAt: number | null
}

interface ExpectedInsightsGroupStats {
  pipeline: string
  group: number
  count: number
  rollbacks: number
  failed: { begin: number; commit: number; rollback: number; timeout: number }
  holdP50Ms: number
  holdP95Ms: number
  holdMaxMs: number
  waitMaxMs: number
}

interface ExpectedInsightsLoadSample {
  at: number
  ms: number
  rssBytes: number
  heapUsedBytes: number
  externalBytes: number
  cpuShare: number
  loopShare: number
  loopDelayP99Ms: number
  loopDelayMaxMs: number
  groupShare: number
  busyShare: number
  timedOutCalls: number
  abortedGroups: number
}

interface ExpectedInsightsLoad {
  limitBytes: number | null
  peakRssBytes: number
  waits: { count: number; over10Ms: number; timedOut: number; totalMs: number; maxMs: number }
  groupShareOver50: number
  recent: ExpectedInsightsLoadSample[]
  sinceStart: ExpectedInsightsLoadSample[]
}

interface ExpectedInsightsRecentFailure {
  at: number
  runId: string
  pipeline: string
  trigger: { kind: string; name: string }
  status: number
  ms: number
  code?: string
  reason?: string
  requestId?: string
  step?: string
  message?: string
}

interface ExpectedEventsRetryResult {
  retried: number
}

interface ExpectedEventsRetryAllResult {
  retried: number
  skipped: number
}

interface ExpectedIdentity {
  id: string
  claims: { roles: string[]; username?: string }
}

interface ExpectedLoginResponse {
  token: string
  identity: ExpectedIdentity
  recoveryCodes?: string[]
  _events: ExpectedEventRelayStatus
}

interface ExpectedMediaFolderDeleteResponse {
  ok: boolean
  removed: number
  ids: string[]
  _events: ExpectedEventRelayStatus
}

interface ExpectedPublishAllReport {
  marked: number
  redirects: {
    rules: number
    skipped: string[]
    skippedRules: {
      field?: 'from' | 'to' | 'status'
      path?: string
      reason: import('./api').RedirectRuleReason
      row: number
    }[]
  }
}

interface ExpectedBrokenReference {
  broken: boolean
  checkedAt: number | null
  field: string
  fromId: string
  fromType: string
  locale: string
  toId: string
  toTarget: string
  via: 'field' | 'body'
}

interface ExpectedBrokenLink {
  checkedAt: number | null
  error: string | null
  field: string
  fromId: string
  fromType: string
  locale: string
  ok: boolean | null
  status: number | null
  url: string
}

interface ExpectedImageSizeRow {
  fit: 'inside' | 'cover'
  format: 'webp' | 'original'
  height?: number | null
  name: string
  quality: number
  source: 'default' | 'config' | 'registered'
  updatedAt: number
  used: boolean
  variants: { done: number; error: number; failed: number; pending: number }
  width: number
}

interface ExpectedImagesStatus {
  failed: {
    recent: {
      attempts: number
      code:
        | 'undecodable'
        | 'render-timeout'
        | 'content-mismatch'
        | 'render-crashed'
        | 'render-over-memory'
        | 'render-failed'
        | 'empty-render'
        | 'storage-write-failed'
        | 'attempts-exhausted'
        | 'unknown'
      error: string | null
      mediaId: string
      size: string
      updatedAt: number
    }[]
    variants: number
  }
  job: ExpectedImagesJob | null
  orphaned: { sizes: string[]; variants: number }
  registrySeen: boolean
  sizes: ExpectedImageSizeRow[]
}

interface ExpectedMediaReconcileReport {
  blobsWithoutRow: string[]
  legacyKeys: string[]
  rowsWithoutBlob: string[]
}

interface ExpectedMediaRepairPublicReport {
  _publicMedia: { missing: number; removed: number; written: number }
  _publicVariants: { missing: number; planned: number; removed: number; written: number }
}

interface ExpectedQueueBlocked {
  event: string
  id: string
  pipeline: string
  startedAt: number
}

interface ExpectedEventsQueueStatus {
  dead: number
  done24h: number
  lanes: {
    [lane: string]: {
      blocked: ExpectedQueueBlocked | null
      oldestPendingAt: number | null
      pending: number
      running: number
    }
  }
  oldestPendingAt: number | null
  pending: number
  running: number
  worker: { blocked: ExpectedQueueBlocked | null; lastTickAt: number | null; running: boolean }
}

interface ExpectedInsightsStats {
  events: ExpectedInsightsEventStats[]
  generatedAt: number
  groups: ExpectedInsightsGroupStats[]
  pipelines: ExpectedInsightsPipelineStats[]
  process: { pid: number; startedAt: number; uptimeMs: number }
  recentFailures: ExpectedInsightsRecentFailure[]
  runs: { active: number; errors: number; failed: number; total: number }
  steps: ExpectedInsightsStepStats[]
}

interface ExpectedJsonSchema {
  [key: string]: unknown
}

interface ExpectedInsightsStep {
  description: {
    anonymous?: 'required'
    atomicSafe?: boolean
    binary?: boolean
    errors?: { [key: string]: string }
    extendsItems?: ExpectedJsonSchema
    extendsOutput?: ExpectedJsonSchema
    input?: ExpectedJsonSchema
    multipart?: boolean
    narrows?: { answers: { [key: string]: string[] }; shape: 'item' | 'list' | 'array' | 'file' }
    output?: ExpectedJsonSchema
    query?: { [key: string]: ExpectedJsonSchema }
    reads: string[]
    security?: 'required' | 'optional'
    summary: string
    terminalOutput?: ExpectedJsonSchema
    writes: string[]
  }
  factory: boolean
  module: string
  name: string
}

interface ExpectedSingleMeta {
  _locales?: { [key: string]: string }
  _translations?: { [key: string]: boolean }
  createdAt?: number
  id?: string
  updatedAt?: number
}

interface ExpectedRedirectsDocument extends ExpectedSingleMeta {
  rules?: { from: string; to: string; status?: string }[] | null
}

interface ExpectedSettingsDocument extends ExpectedSingleMeta {
  [field: string]: unknown
  _links?: { [key: string]: { broken?: boolean; locale?: string; path?: string } }
  description?: string | null
  mounts?: unknown
  navigation?: unknown
  title?: string | null
  titlePosition?: 'suffix' | 'prefix' | null
  titleSeparator?: string | null
}

describe('the public API types keep exactly their published shape', () => {
  it('MediaItem', () => {
    expectTypeOf<MediaItem>().toEqualTypeOf<ExpectedMediaItem>()
  })

  it('ReplicationStatus', () => {
    expectTypeOf<ReplicationStatus>().toEqualTypeOf<ExpectedReplicationStatus>()
  })

  it('ReplicationSnapshotResult', () => {
    expectTypeOf<ReplicationSnapshotResult>().toEqualTypeOf<ExpectedReplicationSnapshotResult>()
  })

  it('DeadEvent, including the runId of the run that raised the dead row', () => {
    expectTypeOf<DeadEvent>().toEqualTypeOf<ExpectedDeadEvent>()
  })

  it('EventRelayStatus, the `_events` member events.relay adds to a write response', () => {
    expectTypeOf<EventRelayStatus>().toEqualTypeOf<ExpectedEventRelayStatus>()
  })

  it('EventDeliveryStatus, the deliveries a delivery module gave up on', () => {
    expectTypeOf<EventDeliveryStatus>().toEqualTypeOf<ExpectedEventDeliveryStatus>()
  })

  it('RevisionRestoreResponse extends the document with the restore report and the relay status', () => {
    expectTypeOf<Pick<RevisionRestoreResponse, 'restore' | '_events'>>().toEqualTypeOf<{
      restore?: import('./api').RestoreReport
      _events?: EventRelayStatus
    }>()
  })

  it('StaleStatus, the re-render backlog of the static delivery and the outcome of its last index exports', () => {
    expectTypeOf<StaleStatus>().toEqualTypeOf<ExpectedStaleStatus>()
  })

  it('PublishStatusEntry carries whether the output waits for or failed its re-render', () => {
    expectTypeOf<
      Pick<PublishStatusEntry, 'stale' | 'staleSince' | 'staleFailed' | 'staleError' | 'dependencies'>
    >().toEqualTypeOf<{
      stale: boolean
      staleSince: number | null
      staleFailed: boolean
      staleError: string | null
      dependencies: number | null
    }>()
  })

  it('RedirectHit narrows status to the codes a redirect rule can compile to', () => {
    expectTypeOf<RedirectHit>().toEqualTypeOf<{ status: 301 | 302 | 307 | 308; to: string; maxAge?: number }>()
  })

  it('User, a user account', () => {
    expectTypeOf<User>().toEqualTypeOf<ExpectedUser>()
  })

  it('MediaFolder, a folder and the files in it', () => {
    expectTypeOf<MediaFolder>().toEqualTypeOf<ExpectedMediaFolder>()
  })

  it('MediaFolderRenameResponse', () => {
    expectTypeOf<MediaFolderRenameResponse>().toEqualTypeOf<ExpectedMediaFolderRenameResponse>()
  })

  it('RebuildReport, the result of rebuilding the reference or link index', () => {
    expectTypeOf<RebuildReport>().toEqualTypeOf<ExpectedRebuildReport>()
  })

  it('RetryStaleReport', () => {
    expectTypeOf<RetryStaleReport>().toEqualTypeOf<ExpectedRetryStaleReport>()
  })

  it('MediaExportReport', () => {
    expectTypeOf<MediaExportReport>().toEqualTypeOf<ExpectedMediaExportReport>()
  })

  it('ImagesPruneResult', () => {
    expectTypeOf<ImagesPruneResult>().toEqualTypeOf<ExpectedImagesPruneResult>()
  })

  it('ImagesJob, the background job of the image variants that ImagesRetryFailedResult carries', () => {
    expectTypeOf<ImagesJob>().toEqualTypeOf<ExpectedImagesJob>()
  })

  it('ImagesRetryFailedResult', () => {
    expectTypeOf<ImagesRetryFailedResult>().toEqualTypeOf<ExpectedImagesRetryFailedResult>()
  })

  it('InsightsHttpTrigger', () => {
    expectTypeOf<InsightsHttpTrigger>().toEqualTypeOf<ExpectedInsightsHttpTrigger>()
  })

  it('InsightsEventTrigger', () => {
    expectTypeOf<InsightsEventTrigger>().toEqualTypeOf<ExpectedInsightsEventTrigger>()
  })

  it('InsightsCronTrigger', () => {
    expectTypeOf<InsightsCronTrigger>().toEqualTypeOf<ExpectedInsightsCronTrigger>()
  })

  it('InsightsPipelineStats', () => {
    expectTypeOf<InsightsPipelineStats>().toEqualTypeOf<ExpectedInsightsPipelineStats>()
  })

  it('InsightsStepStats', () => {
    expectTypeOf<InsightsStepStats>().toEqualTypeOf<ExpectedInsightsStepStats>()
  })

  it('InsightsEventStats', () => {
    expectTypeOf<InsightsEventStats>().toEqualTypeOf<ExpectedInsightsEventStats>()
  })

  it('InsightsGroupStats', () => {
    expectTypeOf<InsightsGroupStats>().toEqualTypeOf<ExpectedInsightsGroupStats>()
  })

  it('InsightsLoad and its samples', () => {
    expectTypeOf<InsightsLoad>().toEqualTypeOf<ExpectedInsightsLoad>()
    expectTypeOf<InsightsLoadSample>().toEqualTypeOf<ExpectedInsightsLoadSample>()
  })

  it('InsightsRecentFailure', () => {
    expectTypeOf<InsightsRecentFailure>().toEqualTypeOf<ExpectedInsightsRecentFailure>()
  })

  it('EventsRetryResult', () => {
    expectTypeOf<EventsRetryResult>().toEqualTypeOf<ExpectedEventsRetryResult>()
  })

  it('EventsRetryAllResult', () => {
    expectTypeOf<EventsRetryAllResult>().toEqualTypeOf<ExpectedEventsRetryAllResult>()
  })

  it('Identity, with the roles every authn module sets and the username only authn-multi sets', () => {
    expectTypeOf<Identity>().branded.toEqualTypeOf<ExpectedIdentity>()
  })

  it('LoginResponse, with the recovery codes of a first sign-in and the relay status', () => {
    expectTypeOf<LoginResponse>().branded.toEqualTypeOf<ExpectedLoginResponse>()
  })

  it('MediaFolderDeleteResponse, with the ids of the removed items', () => {
    expectTypeOf<MediaFolderDeleteResponse>().toEqualTypeOf<ExpectedMediaFolderDeleteResponse>()
  })

  it('PublishAllReport, with the redirect rules the re-render compiled and skipped', () => {
    expectTypeOf<PublishAllReport>().toEqualTypeOf<ExpectedPublishAllReport>()
  })

  it('BrokenReference, with where the reference sits and an unchecked time as null', () => {
    expectTypeOf<BrokenReference>().toEqualTypeOf<ExpectedBrokenReference>()
  })

  it('BrokenLink, with an unchecked link as ok null', () => {
    expectTypeOf<BrokenLink>().toEqualTypeOf<ExpectedBrokenLink>()
  })

  it('ImagesStatus, with the failed variants always present', () => {
    expectTypeOf<ImagesStatus>().toEqualTypeOf<ExpectedImagesStatus>()
  })

  it('MediaReconcileReport, with the blobs kept in the old key layout', () => {
    expectTypeOf<MediaReconcileReport>().toEqualTypeOf<ExpectedMediaReconcileReport>()
  })

  it('MediaRepairPublicReport, with the public variants always present', () => {
    expectTypeOf<MediaRepairPublicReport>().toEqualTypeOf<ExpectedMediaRepairPublicReport>()
  })

  it('EventsQueueStatus, with the lanes and the event that blocks a lane', () => {
    expectTypeOf<EventsQueueStatus>().toEqualTypeOf<ExpectedEventsQueueStatus>()
  })

  it('InsightsStats, with the recent failures always present', () => {
    expectTypeOf<InsightsStats>().toEqualTypeOf<ExpectedInsightsStats>()
  })

  it('InsightsStep, whose description is always present', () => {
    expectTypeOf<InsightsStep>().toEqualTypeOf<ExpectedInsightsStep>()
  })

  it('RedirectsDocument, the redirects single with its rules in the shape every write is validated against', () => {
    expectTypeOf<RedirectsDocument>().branded.toEqualTypeOf<ExpectedRedirectsDocument>()
  })

  it('SettingsDocument, the settings single as a caller with every field receives it', () => {
    expectTypeOf<SettingsDocument>().branded.toEqualTypeOf<ExpectedSettingsDocument>()
  })

  it('AnonymousOf reads the anonymous answer of an operation that documents one, and refuses any other', () => {
    expectTypeOf<AnonymousOf<'getMedia'>>().toHaveProperty('path')
    expectTypeOf<AnonymousOf<'getMedia'>>().not.toHaveProperty('folder')
    expectTypeOf<AnonymousOf<'getMedia'>['focus']>().toEqualTypeOf<{
      h: number
      w: number
      x: number
      y: number
    } | null>()
    expectTypeOf<AnonymousOf<'getMedia'>['framing']>().toEqualTypeOf<{ height: number | null; width: number | null }>()
    expectTypeOf<AnonymousOf<'getMedia'>['variants'][number]['crop']>().toEqualTypeOf<{
      height: number
      left: number
      top: number
      width: number
    } | null>()
    // @ts-expect-error createPage documents no anonymous answer
    expectTypeOf<AnonymousOf<'createPage'>>().toBeNever()
  })
})
