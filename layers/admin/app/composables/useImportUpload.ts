import { computed, onUnmounted, ref, shallowRef, type Ref } from 'vue'
import { beforeAccountLeave } from '../utils/account-state'
import { outcomeWords, type OutcomeWords } from '../utils/api-failure'
import { apiErrorCode, apiErrorDetails, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import type { DisplayText } from '../utils/display-text'
import type { TransferJob } from '../types/api'
import type { BusyRetry } from '../utils/busy-retry'
import { isOpenUpload } from '../utils/transfer'
import { useActionDeps } from './useActionDeps'
import { useOpenUploads } from './useOpenUploads'
import type { UploadedFile, useTransferTracker } from './useTransferTracker'
import { useUploadLimit } from './useUploadLimit'
import { useUploadTransport } from './useUploadTransport'

export interface ImportUploadOptions {
  /** The import the page follows. */
  tracker: Pick<ReturnType<typeof useTransferTracker>, 'id' | 'job' | 'file' | 'track'>
  error: Ref<DisplayText | null>
  /** Reads the followed import again. */
  read: () => Promise<void>
  /** Puts a failure into `error`; `lead` says what failed. */
  fail: (e: unknown, lead: string, outcome: OutcomeWords) => void
}

const PART_BYTES = 4 * 1024 * 1024

async function sha256Of(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * The upload of a transfer file in parts. The server gives back the user's open upload of the same file, so an upload
 * that was stopped, failed or left goes on behind the last part that arrived, also after a reload. Uploading another
 * file discards the open upload the page follows, after a question (`replacing`) when some of it has arrived.
 */
export function useImportUpload(options: ImportUploadOptions) {
  const { tracker, error, read, fail } = options
  const { id, job, file: followed, track } = tracker
  const { openUploads, limited, discarding, discard, stateOf, endUpload, listUploads } = useOpenUploads(options)
  const deps = useActionDeps()
  const send = useUploadTransport()
  const uploadLimit = useUploadLimit()
  const file = shallowRef<File | null>(null)
  const sent = ref(0)
  const uploading = ref(false)
  const repeat = ref<BusyRetry | null>(null)
  const stopped = ref(false)
  const comparing = ref(false)
  const replacing = ref<TransferJob | null>(null)
  let abort: AbortController | null = null
  let checksum: { file: File; sha256: string } | null = null
  let disposed = false

  const kept = computed(() => {
    const open = uploading.value ? null : job.value
    return open !== null && isOpenUpload(open.phase) && open.expiresAt > Date.now() ? open : null
  })
  const keptName = computed(() => (kept.value === null ? null : (followed.value?.name ?? null)))

  const stopReporting = beforeAccountLeave(() =>
    Promise.resolve(
      uploading.value && file.value !== null
        ? [
            {
              kind: 'upload' as const,
              what: file.value.name,
              done: () =>
                !uploading.value && error.value === null && job.value !== null && job.value.phase !== 'uploading',
            },
          ]
        : [],
    ),
  )

  async function fileOf(chosen: File): Promise<UploadedFile> {
    if (checksum?.file !== chosen) checksum = { file: chosen, sha256: await sha256Of(chosen) }
    return { name: chosen.name, sha256: checksum.sha256 }
  }

  async function otherUpload(chosen: File): Promise<TransferJob | null> {
    const { sha256 } = await fileOf(chosen)
    const now = id.value === null ? null : await stateOf(id.value)
    if (now === null || !isOpenUpload(now.phase)) return null
    if (id.value === now.id) job.value = now
    const known = followed.value?.sha256
    return now.size !== chosen.size || (known !== undefined && known !== sha256) ? now : null
  }

  async function makeRoom(chosen: File, agreed: string | null): Promise<boolean> {
    comparing.value = true
    try {
      const other = await otherUpload(chosen)
      if (disposed || file.value !== chosen) return false
      if (other === null) return true
      if (other.received > 0 && other.id !== agreed) {
        replacing.value = other
        return false
      }
      await endUpload(other.id)
      if (id.value === other.id) track(null)
      return !disposed && file.value === chosen
    } catch (e) {
      if (!disposed) await failed(e)
      return false
    } finally {
      comparing.value = false
    }
  }

  async function openFor(chosen: File, abandoned: () => boolean): Promise<TransferJob | null> {
    const { sha256 } = await fileOf(chosen)
    if (abandoned()) return null
    const opened = await deps.api<TransferJob>(deps.capabilities.route('createTransferUpload'), {
      body: { size: chosen.size, sha256 },
    })
    return abandoned() ? null : opened
  }

  async function caughtUp(e: unknown, before: TransferJob): Promise<TransferJob> {
    const reason = apiErrorDetails(e)?.reason
    if (apiErrorCode(e) !== 'CONFLICT' || (reason !== 'order' && reason !== 'phase')) throw e
    const now = await deps.api<TransferJob>(deps.capabilities.route('readTransferJob', { id: before.id }))
    if (now.phase === before.phase && now.received === before.received) throw e
    return now
  }

  async function sendParts(opened: TransferJob, chosen: File, control: AbortController): Promise<TransferJob> {
    await uploadLimit.ensure()
    const partBytes = Math.min(PART_BYTES, uploadLimit.maxUploadBytes.value ?? PART_BYTES)
    let at = opened
    while (at.phase === 'uploading' && at.received < at.size && !control.signal.aborted) {
      const before = at
      const { received, parts } = before
      const body = new FormData()
      body.append('part', String(parts))
      body.append('file', chosen.slice(received, received + partBytes), chosen.name)
      const next = await send<TransferJob>(deps.capabilities.route('uploadTransferPart', { id: before.id }), body, {
        signal: control.signal,
        onProgress: (progress) => {
          sent.value = received + progress.loaded
        },
        onBusy: (retry) => {
          repeat.value = retry
          sent.value = received
        },
      }).catch((e: unknown) => caughtUp(e, before))
      if (control.signal.aborted) break
      repeat.value = null
      at = next
      job.value = at
      sent.value = at.received
    }
    return at
  }

  async function start(agreed: string | null): Promise<void> {
    const chosen = file.value
    if (chosen === null || comparing.value) return
    error.value = null
    const mayBeOpen = id.value !== null && (job.value === null || isOpenUpload(job.value.phase))
    if (mayBeOpen && !(await makeRoom(chosen, agreed))) return
    uploading.value = true
    sent.value = 0
    stopped.value = false
    listUploads()
    const control = new AbortController()
    abort = control
    const abandoned = () => control.signal.aborted
    try {
      const opened = await openFor(chosen, abandoned)
      if (opened === null) return
      track(opened.id, await fileOf(chosen))
      job.value = opened
      sent.value = opened.received
      let at: TransferJob | null = await sendParts(opened, chosen, control)
      if (at.phase === 'uploading' && !abandoned()) at = await openFor(chosen, abandoned)
      if (at === null || abandoned()) return
      uploading.value = false
      if (at.phase !== 'uploaded') return
      const staged = await deps.api<TransferJob>(deps.capabilities.route('stageTransfer', { id: at.id }))
      if (id.value === staged.id) job.value = staged
    } catch (e) {
      if (!abandoned()) await failed(e)
    } finally {
      if (abort === control) {
        uploading.value = false
        repeat.value = null
        abort = null
      }
    }
  }

  async function failed(e: unknown): Promise<void> {
    const details = apiErrorDetails(e)
    if (apiErrorCode(e) === 'ABORTED') return
    if (apiErrorStatus(e) === 413 && details?.reason === undefined) {
      error.value = deps.t('transfer.error.tooLarge')
      return
    }
    listUploads(details)
    try {
      await read()
    } catch (unread) {
      if (apiErrorCode(unread) === 'NOT_FOUND') track(null)
    }
    if (job.value?.phase !== 'failed') fail(e, deps.t('transfer.error.upload'), outcomeWords(deps.t, 'importUpload'))
  }

  function halt() {
    abort?.abort()
    abort = null
    uploading.value = false
    repeat.value = null
  }

  function stopUpload() {
    if (!uploading.value) return
    halt()
    stopped.value = true
    void read().catch(() => undefined)
  }

  const upload = () => start(null)

  async function replaceUpload(): Promise<void> {
    const agreed = replacing.value?.id ?? null
    replacing.value = null
    await start(agreed)
  }

  function keepUpload() {
    replacing.value = null
  }

  function choose(chosen: File | null) {
    file.value = chosen
    checksum = null
    replacing.value = null
    error.value = null
    stopped.value = false
    listUploads()
  }

  function clearUpload() {
    halt()
    choose(null)
    sent.value = 0
  }

  onUnmounted(() => {
    disposed = true
    stopReporting()
    abort?.abort()
  })

  return {
    file,
    sent,
    uploading,
    repeat,
    stopped,
    kept,
    keptName,
    comparing,
    replacing,
    openUploads,
    limited,
    discarding,
    upload,
    replaceUpload,
    keepUpload,
    stopUpload,
    choose,
    clearUpload,
    discard,
  }
}
