import { ref, computed, getCurrentScope, onScopeDispose } from 'vue'
import { beforeAccountLeave } from '../utils/account-state'
import type { MediaItem, Provenance } from '#kestrel-admin/types/api'
import { upload } from '#kestrel-admin/actions/media'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import type { PendingUpload } from '../utils/dnd'
import { humanizeSize } from '../utils/library'
import { exceedsUploadLimit } from '../utils/upload-limit'
import { exceedsPixelLimit, imageDimensions, pixelRefusal, type ImageDimensions } from '../utils/pixel-limit'
import {
  createUploadQueue,
  isRetryable,
  summarizeUploads,
  type QueueEntry,
  type QueueStatus,
} from '../utils/upload-queue'
import { useUploadLimit } from './useUploadLimit'
import { useUploadTransport } from './useUploadTransport'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'

export type UploadStatus = QueueStatus

export interface UploadItem extends QueueEntry {
  file: File
  filename: string
  folder: string
  /** `null` where the account may not set the origin, so none is sent. */
  provenance?: Provenance | null
  totalKnown?: boolean
  /** The `x-request-id` of the last failed attempt, the error id its message names. */
  requestId?: string
  /** The run id of the last failed attempt, the error id when the answer carried no request id. */
  runId?: string
  /** A line short enough for a tile when the full `message` is a sentence; the tile falls back to the message. */
  shortMessage?: string
  result?: MediaItem
}

export interface UploadCallbacks {
  onQueued?: (item: UploadItem) => void

  onReady?: (item: UploadItem) => void

  /** Called when the queue is idle; `stopped` when an expired session ended the run. */
  onSettled?: (run: { stopped: boolean }) => void

  onError?: (item: UploadItem) => void

  /** Called for a file that the client or the server refused, which is not sent again. */
  onRefused?: (item: UploadItem) => void
}

export interface UseMediaUploadOptions extends UploadCallbacks {
  /** Uploads that run at the same time; 1 when unset. */
  concurrency?: number
}

export function uploadFailed(item: Pick<UploadItem, 'status'>): boolean {
  return item.status === 'failed'
}

export function useMediaUpload(options: UseMediaUploadOptions = {}) {
  const deps = useActionDeps()
  const { seesMediaField } = useSeenFields()
  const transport = useUploadTransport()
  const queue = ref<UploadItem[]>([])
  const { maxUploadBytes, maxPixels, limitError, ensure: ensureUploadLimit } = useUploadLimit()
  let seq = 0

  const summary = computed(() => summarizeUploads(queue.value))
  const active = computed(() => summary.value.queued + summary.value.active > 0)
  const sending = computed(() =>
    queue.value.some((item) => item.status === 'queued' || item.status === 'uploading' || item.status === 'postponed'),
  )
  const counts = computed(() => ({
    total: summary.value.total,
    done: summary.value.done,
    failed: summary.value.failed,
  }))

  function notifySettled(item: UploadItem) {
    if (item.status === 'done') options.onReady?.(item)
    else if (uploadFailed(item)) options.onError?.(item)
    else if (item.status === 'skipped') options.onRefused?.(item)
  }

  const runner = createUploadQueue<UploadItem>({
    items: () => queue.value,
    concurrency: options.concurrency,
    upload: async (item, signal, cancelled) => {
      const result = await runAction(upload, { deps, item, provenance: item.provenance, transport, signal, cancelled })
      toastUnexpected(deps, result)
    },
    failUnexpected: (item) => {
      item.message = deps.t('media.uploadFailedReason')
    },
    stopOn: (item) => item.code === 'UNAUTHENTICATED',
    onItemSettled: notifySettled,
    onIdle: (run) => options.onSettled?.(run),
  })
  let disposed = false
  if (getCurrentScope())
    onScopeDispose(() => {
      disposed = true
      runner.dispose()
    })

  const unsettled = (i: UploadItem) =>
    i.status === 'queued' || i.status === 'uploading' || i.status === 'processing' || i.status === 'postponed'

  const stopReporting = beforeAccountLeave(() =>
    Promise.resolve(
      queue.value
        .filter(unsettled)
        .map((item) => ({ kind: 'upload' as const, what: item.filename, done: () => item.status === 'done' })),
    ),
  )
  if (getCurrentScope()) onScopeDispose(stopReporting)

  function clearFinished() {
    queue.value = queue.value.filter(unsettled)
  }

  function clearForNewBatch() {
    queue.value = queue.value.filter((i) => unsettled(i) || (i.status === 'failed' && isRetryable(i)))
  }

  function addItem(
    pending: PendingUpload,
    provenance: Provenance | undefined,
    max: number | null,
    size: ImageDimensions | null,
  ): UploadItem {
    const item: UploadItem = {
      id: `u${++seq}`,
      file: pending.file,
      filename: pending.file.name,
      folder: seesMediaField('folder') ? pending.folder : '',
      provenance: seesMediaField('provenance') ? provenance : null,
      status: 'queued',
      progress: 0,
    }
    if (max !== null && exceedsUploadLimit(pending.file.size, max)) {
      item.status = 'skipped'
      item.code = 'TOO_LARGE'
      item.message = deps.t('media.upload.tooLargeShort', {
        size: humanizeSize(pending.file.size, deps.lang?.()),
        limit: humanizeSize(max, deps.lang?.()),
      })
      item.shortMessage = deps.t('media.upload.tooLargeTile', {
        size: humanizeSize(pending.file.size, deps.lang?.()),
        limit: humanizeSize(max, deps.lang?.()),
      })
    } else if (exceedsPixelLimit(size, maxPixels.value)) {
      const refusal = pixelRefusal(deps.t, deps.lang?.(), size, maxPixels.value ?? 0)
      item.status = 'skipped'
      item.code = 'TOO_MANY_PIXELS'
      item.message = refusal.message
      item.shortMessage = refusal.short
    }
    queue.value.push(item)
    return queue.value[queue.value.length - 1]!
  }

  function safely(callback: () => void) {
    try {
      callback()
    } catch (error) {
      console.error(error)
    }
  }

  async function enqueueUploads(uploads: PendingUpload[], provenance?: Provenance) {
    await ensureUploadLimit()
    if (disposed) return
    if (!active.value) clearForNewBatch()
    const sizes = maxPixels.value === null ? [] : await Promise.all(uploads.map((u) => imageDimensions(u.file)))
    if (disposed) return
    const added = uploads.map((u, i) => addItem(u, provenance, maxUploadBytes.value, sizes[i] ?? null))
    for (const item of added) {
      if (item.status === 'queued') safely(() => options.onQueued?.(item))
      else safely(() => notifySettled(item))
    }
    await runner.start()
  }

  function enqueue(files: File[], folder: string, provenance?: Provenance) {
    return enqueueUploads(
      files.map((file) => ({ file, folder })),
      provenance,
    )
  }

  function reset() {
    runner.cancel()
    queue.value = []
  }

  function dismiss(id: string) {
    const index = queue.value.findIndex((i) => i.id === id)
    if (index !== -1) queue.value.splice(index, 1)
  }

  return {
    queue,
    active,
    sending,
    counts,
    summary,
    limitError,
    maxUploadBytes,
    maxPixels,
    ensureUploadLimit,
    enqueue,
    enqueueUploads,
    reset,
    dismiss,
    clearFinished,
    retry: runner.retry,
    retryFailed: runner.retryFailed,
    cancel: runner.cancel,
    cancelItem: runner.cancelItem,
    canRetry: isRetryable,
  }
}
