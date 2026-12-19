import { describe, expectTypeOf, it } from 'vitest'
import type { AnonymousOf, DeadEvent, EventDeliveryStatus, EventRelayStatus, EventsRetryResult, ImagesJob, ImagesPruneResult, ImagesRetryFailedResult, InsightsCronTrigger, InsightsEventStats, InsightsEventTrigger, InsightsHttpTrigger, InsightsPipelineStats, InsightsRatelimitBucket, InsightsRecentFailure, InsightsStepStats, MediaExportReport, MediaFolder, MediaFolderRenameResponse, MediaItem, PublishStatusEntry, RebuildReport, RedirectHit, ReplicationSnapshotResult, ReplicationStatus, RetryStaleReport, RevisionRestoreResponse, StaleStatus, User } from './api'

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

interface ExpectedReplicationStatus {
  generation: string | null
  lastCheckpointAt: number | null
  lastSnapshotAt: number | null
  lastSyncAt: number | null
  lineage: number
  note: string | null
  notes: { code: 'restore-prepared' | 'empty-start' | 'sync-behind' | 'other-writer' | 'database-size' | 'lock-heartbeat-failed' | 'lock-lost', text: string }[]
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
    llmsFull: ExpectedExportOutcome | null
  }
  undelivered: {
    at: number
    outputs: { count: number; locale: string; type: string }[]
  } | null
  orphans: {
    at: number
    count: number
    paths: string[]
  } | null
}

interface ExpectedExportOutcome {
  at: number
  entries: number
  error: string | null
  skipped: boolean
}

interface ExpectedUser { id: string; username: string; roles: string[]; active: boolean; createdAt: number }

interface ExpectedMediaFolder { folder: string; count: number }

interface ExpectedMediaFolderRenameResponse { folder: string; moved: number }

interface ExpectedRebuildReport { documents: number; entries: number }

interface ExpectedRetryStaleReport { retried: number }

interface ExpectedMediaExportReport { written: number; skipped: number; missing: number; conflicts: number; variants: { written: number; skipped: number } }

interface ExpectedImagesPruneResult { sizes: number; variants: number }

interface ExpectedImagesJob {
  cursor: string
  done: number
  error: string | null
  failed: number
  finishedAt: number | null
  id: string
  startedAt: number
  state: 'running' | 'paused' | 'done' | 'error'
  total: number
  updatedAt: number
}

interface ExpectedImagesRetryFailedResult { variants: number; media: number; job: ImagesJob | null }

interface ExpectedInsightsHttpTrigger { method: string; path: string; pipeline: string }

interface ExpectedInsightsEventTrigger { event: string; pipeline: string }

interface ExpectedInsightsCronTrigger { expression: string; pipeline: string }

interface ExpectedInsightsPipelineStats { name: string; count: number; failed: number; errors: number; p50Ms: number; p95Ms: number; lastAt: number | null }

interface ExpectedInsightsStepStats { pipeline: string; step: string; count: number; failed: number; errors: number; p50Ms: number; p95Ms: number }

interface ExpectedInsightsEventStats { name: string; count: number; lastAt: number | null }

interface ExpectedInsightsRatelimitBucket { key: string; remaining: number; resetAt: number }

interface ExpectedInsightsRecentFailure {
  at: number
  runId: string
  pipeline: string
  trigger: { kind: string; name: string }
  status: number
  ms: number
  code?: string
  step?: string
  message?: string
}

interface ExpectedEventsRetryResult { retried: number }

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
    expectTypeOf<Pick<RevisionRestoreResponse, 'restore' | '_events'>>().toEqualTypeOf<{ restore?: import('./api').RestoreReport, _events?: EventRelayStatus }>()
  })

  it('StaleStatus, the re-render backlog of the static delivery and the outcome of its last index exports', () => {
    expectTypeOf<StaleStatus>().toEqualTypeOf<ExpectedStaleStatus>()
  })

  it('PublishStatusEntry carries whether the output waits for or failed its re-render', () => {
    expectTypeOf<Pick<PublishStatusEntry, 'stale' | 'staleSince' | 'staleFailed' | 'staleError' | 'dependencies'>>().toEqualTypeOf<{
      stale: boolean
      staleSince: number | null
      staleFailed: boolean
      staleError: string | null
      dependencies: number | null
    }>()
  })

  it('RedirectHit narrows status to the codes a redirect rule can compile to', () => {
    expectTypeOf<RedirectHit>().toEqualTypeOf<{ status: 301 | 302 | 307 | 308, to: string }>()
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

  it('InsightsRatelimitBucket', () => {
    expectTypeOf<InsightsRatelimitBucket>().toEqualTypeOf<ExpectedInsightsRatelimitBucket>()
  })

  it('InsightsRecentFailure', () => {
    expectTypeOf<InsightsRecentFailure>().toEqualTypeOf<ExpectedInsightsRecentFailure>()
  })

  it('EventsRetryResult', () => {
    expectTypeOf<EventsRetryResult>().toEqualTypeOf<ExpectedEventsRetryResult>()
  })

  it('AnonymousOf reads the anonymous answer of an operation that documents one, and refuses any other', () => {
    expectTypeOf<AnonymousOf<'getMedia'>>().toHaveProperty('path')
    expectTypeOf<AnonymousOf<'getMedia'>>().not.toHaveProperty('folder')
    expectTypeOf<AnonymousOf<'getMedia'>['focus']>().toEqualTypeOf<{ h: number; w: number; x: number; y: number } | null>()
    expectTypeOf<AnonymousOf<'getMedia'>['framing']>().toEqualTypeOf<{ height: number | null; width: number | null }>()
    expectTypeOf<AnonymousOf<'getMedia'>['variants'][number]['crop']>().toEqualTypeOf<{ height: number; left: number; top: number; width: number } | null>()
    // @ts-expect-error createPage documents no anonymous answer
    expectTypeOf<AnonymousOf<'createPage'>>().toBeNever()
  })
})
