import { computed, onUnmounted, ref, shallowRef, type Ref, type WritableComputedRef } from 'vue'
import { beforeAccountLeave } from '../utils/account-state'
import { apiErrorCode, apiErrorDetails, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import type { DisplayText } from '../utils/display-text'
import type { OpenTransferUpload, TransferJob } from '../types/api'
import type { BusyRetry } from '../utils/busy-retry'
import { useActionDeps } from './useActionDeps'
import { useUploadLimit } from './useUploadLimit'
import { useUploadTransport } from './useUploadTransport'

export interface ImportUploadOptions {
  /** The import the page follows, see `useTransferTracker`. */
  id: Ref<string | null>
  job: WritableComputedRef<TransferJob | null>
  track: (id: string | null) => void
  error: Ref<DisplayText | null>
  /** Reads the followed import again. */
  read: () => Promise<void>
  /** Puts a failure into `error`; `lead` says what failed. */
  fail: (e: unknown, lead: string) => void
}

const PART_BYTES = 4 * 1024 * 1024

async function sha256Of(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * The upload of a transfer file in parts. The server gives back the user's open upload of the same file, so an upload
 * that was stopped, failed or left goes on behind the last part that arrived, also after a reload. Uploading another
 * file discards the open upload the page follows.
 */
export function useImportUpload({ id, job, track, error, read, fail }: ImportUploadOptions) {
  const deps = useActionDeps()
  const send = useUploadTransport()
  const uploadLimit = useUploadLimit()
  const file = shallowRef<File | null>(null)
  const sent = ref(0)
  const uploading = ref(false)
  const repeat = ref<BusyRetry | null>(null)
  const stopped = ref(false)
  const openUploads = ref<OpenTransferUpload[]>([])
  const discarding = ref<string | null>(null)
  let abort: AbortController | null = null
  let checksum: { file: File, sha256: string } | null = null

  const followedUpload = (): TransferJob | null => (job.value?.phase === 'uploading' || job.value?.phase === 'uploaded' ? job.value : null)
  const kept = computed(() => {
    const open = uploading.value ? null : followedUpload()
    return open !== null && open.expiresAt > Date.now() ? open : null
  })

  const stopReporting = beforeAccountLeave(() => Promise.resolve(uploading.value && file.value !== null ? [{ kind: 'upload' as const, what: file.value.name, done: () => !uploading.value && error.value === null && job.value !== null && job.value.phase !== 'uploading' }] : []))

  const cancelUpload = (upload: string) => deps.api<TransferJob>(deps.capabilities.route('cancelTransferJob', { id: upload }))

  async function drop(upload: string): Promise<void> {
    try {
      await cancelUpload(upload)
      if (id.value === upload) track(null)
    } catch {
      return
    }
  }

  async function openFor(chosen: File, abandoned: () => boolean): Promise<TransferJob | null> {
    if (checksum?.file !== chosen) checksum = { file: chosen, sha256: await sha256Of(chosen) }
    const { sha256 } = checksum
    if (abandoned()) return null
    const left = followedUpload()
    if (left !== null && left.size !== chosen.size) await drop(left.id)
    if (abandoned()) return null
    const opened = await deps.api<TransferJob>(deps.capabilities.route('createTransferUpload'), { body: { size: chosen.size, sha256 } })
    if (left !== null && left.size === chosen.size && left.id !== opened.id) await drop(left.id)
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
        onProgress: (progress) => { sent.value = received + progress.loaded },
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

  async function upload(): Promise<void> {
    const chosen = file.value
    if (chosen === null) return
    uploading.value = true
    sent.value = 0
    error.value = null
    stopped.value = false
    openUploads.value = []
    const control = new AbortController()
    abort = control
    const abandoned = () => control.signal.aborted
    try {
      const opened = await openFor(chosen, abandoned)
      if (opened === null) return
      track(opened.id)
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
    if (details?.reason === 'too-many-uploads') openUploads.value = details.uploads ?? []
    try {
      await read()
    } catch (unread) {
      if (apiErrorCode(unread) === 'NOT_FOUND') track(null)
    }
    if (job.value?.phase !== 'failed') fail(e, deps.t('transfer.error.upload'))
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
  }

  function choose(chosen: File | null) {
    file.value = chosen
    checksum = null
    error.value = null
    stopped.value = false
    openUploads.value = []
  }

  function clearUpload() {
    halt()
    choose(null)
    sent.value = 0
  }

  async function discard(upload: string): Promise<boolean> {
    if (discarding.value !== null) return false
    discarding.value = upload
    try {
      await cancelUpload(upload)
    } catch (e) {
      const settled = apiErrorCode(e) === 'NOT_FOUND' || apiErrorDetails(e)?.reason === 'phase'
      if (!settled) {
        fail(e, deps.t('transfer.error.discard'))
        return false
      }
    } finally {
      discarding.value = null
    }
    if (id.value === upload) track(null)
    openUploads.value = []
    error.value = null
    return true
  }

  onUnmounted(() => {
    stopReporting()
    abort?.abort()
  })

  return { file, sent, uploading, repeat, stopped, kept, openUploads, discarding, upload, stopUpload, choose, clearUpload, discard }
}
