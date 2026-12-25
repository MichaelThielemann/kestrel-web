import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { beforeAccountLeave } from '../utils/account-state'
import { apiErrorCode, apiErrorDetails, toApiError, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import type { TransferConflictMode, TransferJob, TransferMode, TransferReportItem, TransferReportPage } from '../types/api'
import { fileParts, isTransferProblem, isTransferRunning, transferFailedDisplay, transferFailureDisplay, transferFailureText, transferRequestText } from '../utils/transfer'
import { compactText, withMessage } from '../utils/display-text'
import { isServerBusy, type BusyRetry } from '../utils/busy-retry'
import { useActionDeps } from './useActionDeps'
import { useTransferTracker } from './useTransferTracker'
import { useUploadLimit } from './useUploadLimit'
import { useUploadTransport } from './useUploadTransport'

export type ImportStep = 'choose' | 'uploading' | 'staged' | 'checking' | 'checked' | 'importing' | 'finished' | 'failed' | 'cancelled'

/** What the editor chose before confirming an import. */
export interface ImportChoice {
  conflictMode: TransferConflictMode
  includeBroken: boolean
  removeHiddenBlocks: boolean
}

const PART_BYTES = 4 * 1024 * 1024
const POLL_MS = 1500
const POLL_MAX_MS = 30_000
const READ_LIMIT_MS = 30_000
const REPORT_PAGE = 500
const REPORT_SHOWN = 1000

async function sha256(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** The import of a transfer file: upload in parts, check, confirm, follow and report, resumed from the import this browser follows. An upload that was stopped or failed goes on with the parts the server does not have yet. */
export function useTransferImport(areaOf: (area: string) => string) {
  const deps = useActionDeps()
  const send = useUploadTransport()
  const uploadLimit = useUploadLimit()
  const t = deps.t
  const { id, job, track } = useTransferTracker()
  const file = shallowRef<File | null>(null)
  const sent = ref(0)
  const uploading = ref(false)
  const repeat = ref<BusyRetry | null>(null)
  const stopped = ref(false)
  const busy = ref(false)
  const error = ref<DisplayText | null>(null)
  const stale = ref(false)
  const unreachable = ref<DisplayText | null>(null)
  const reading = ref(false)
  const refused = ref(false)
  let failures = 0
  const items = ref<TransferReportItem[]>([])
  const problems = computed(() => items.value.filter(isTransferProblem))
  const reportTotal = ref(0)
  let timer: ReturnType<typeof setTimeout> | null = null
  let abort: AbortController | null = null
  let open: { id: string, file: File } | null = null
  let disposed = false

  const step = computed<ImportStep>(() => {
    if (uploading.value) return 'uploading'
    const phase = job.value?.phase
    if (phase === undefined || phase === 'uploading' || phase === 'uploaded') return 'choose'
    if (phase === 'staging' || phase === 'staged') return 'staged'
    if (phase === 'relinking') return 'importing'
    if (phase === 'exporting' || phase === 'packing') return 'choose'
    return phase
  })

  const refusal = computed<DisplayText | null>(() => {
    const failed = job.value
    return failed?.failure ? transferFailureDisplay(failed.failure, transferFailureText(failed.failure, t, areaOf, 'import'), failed.id, t) : null
  })

  const stopReporting = beforeAccountLeave(() => Promise.resolve(uploading.value && file.value !== null ? [{ kind: 'upload' as const, what: file.value.name, done: () => !uploading.value && error.value === null && job.value !== null && job.value.phase !== 'uploading' }] : []))

  function stopPolling() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function answered() {
    failures = 0
    unreachable.value = null
    refused.value = false
  }

  function apply(answer: TransferJob) {
    if (id.value === answer.id) job.value = answer
  }

  async function read(background = false): Promise<void> {
    const asked = id.value
    if (asked === null) return
    const before = job.value
    const outdated = () => disposed || id.value !== asked || job.value !== before
    let answer: TransferJob
    const control = new AbortController()
    const overdue = new Promise<never>((_, reject) => control.signal.addEventListener('abort', () => reject(new Error('read limit reached')), { once: true }))
    const limit = setTimeout(() => control.abort(), READ_LIMIT_MS)
    try {
      answer = await Promise.race([deps.api<TransferJob>(deps.capabilities.route('readTransferJob', { id: asked }), { background, signal: control.signal }), overdue])
    } catch (e) {
      if (outdated()) return
      throw e
    } finally {
      clearTimeout(limit)
    }
    if (!outdated()) job.value = answer
  }

  function poll() {
    stopPolling()
    if (disposed || document.hidden || refused.value) return
    timer = setTimeout(() => { void tick() }, Math.min(POLL_MS * 2 ** failures, POLL_MAX_MS))
  }

  async function tick() {
    if (reading.value) return
    reading.value = true
    try {
      await read(true)
      answered()
    } catch (e) {
      if (apiErrorCode(e) === 'NOT_FOUND') return track(null)
      failures += 1
      refused.value = apiErrorStatus(e) === 403
      if (refused.value || failures > 1) unreachable.value = unreadable(e)
    } finally {
      reading.value = false
    }
    if (job.value !== null && isTransferRunning(job.value.phase)) poll()
    else await loadProblems()
  }

  function unreadable(e: unknown): DisplayText {
    const said = apiErrorDisplay(t, e, t('transfer.error.state'))
    return refused.value ? said : withMessage(said, (message) => `${message} ${t('transfer.error.retrying')}`)
  }

  function readNow(): Promise<void> {
    stopPolling()
    return tick()
  }

  function fail(e: unknown, lead: string) {
    const details = apiErrorDetails(e)
    const reason = details?.reason
    if (isServerBusy(e)) {
      error.value = transferFailedDisplay(t, e, lead, { message: t('upload.busy.failed'), fix: t(open !== null && id.value === open.id ? 'transfer.upload.busyFix' : 'upload.busy.fix') })
      return
    }
    if (apiErrorCode(e) === 'CONFLICT' && (reason === undefined || reason === 'phase')) {
      error.value = details?.phase === 'cancelled' ? compactText(transferRequestText('phase', t, areaOf, 'import', details)) : t('transfer.error.phase')
      stale.value = true
      void read(true).catch(() => undefined)
      return
    }
    error.value = typeof reason === 'string' && reason !== 'phase' ? transferFailedDisplay(t, e, lead, transferRequestText(reason, t, areaOf, 'import', details)) : apiErrorDisplay(t, e, lead)
  }

  async function run(action: () => Promise<void>, lead: string) {
    if (busy.value) return
    busy.value = true
    error.value = null
    stale.value = false
    try {
      await action()
    } catch (e) {
      fail(e, lead)
    } finally {
      busy.value = false
    }
  }

  async function reopen(chosen: File): Promise<TransferJob | null> {
    if (open === null || open.file !== chosen) return null
    track(open.id)
    try {
      await read()
    } catch (e) {
      if (apiErrorCode(e) !== 'NOT_FOUND') throw e
      track(null)
    }
    const found = job.value
    return found?.phase === 'uploading' || found?.phase === 'uploaded' ? found : null
  }

  async function create(chosen: File, abandoned: () => boolean): Promise<TransferJob | null> {
    const checksum = await sha256(chosen)
    if (abandoned()) return null
    const created = await deps.api<TransferJob>(deps.capabilities.route('createTransferUpload'), { body: { size: chosen.size, sha256: checksum } })
    open = { id: created.id, file: chosen }
    return created
  }

  async function upload(): Promise<void> {
    const chosen = file.value
    if (chosen === null) return
    uploading.value = true
    sent.value = 0
    error.value = null
    stopped.value = false
    const control = new AbortController()
    abort = control
    const abandoned = () => control.signal.aborted
    try {
      const target = await reopen(chosen) ?? await create(chosen, abandoned)
      if (target === null || abandoned()) return
      track(target.id)
      job.value = target
      sent.value = target.received
      await uploadLimit.ensure()
      const partBytes = Math.min(PART_BYTES, uploadLimit.maxUploadBytes.value ?? PART_BYTES)
      for (const [index, part] of fileParts(chosen.size, partBytes, target.received).entries()) {
        const body = new FormData()
        body.append('part', String(target.parts + index))
        body.append('file', chosen.slice(part.start, part.end), chosen.name)
        await send(deps.capabilities.route('uploadTransferPart', { id: target.id }), body, {
          signal: control.signal,
          onProgress: (progress) => { sent.value = part.start + progress.loaded },
          onBusy: (retry) => {
            repeat.value = retry
            sent.value = part.start
          },
        })
        repeat.value = null
        sent.value = part.end
      }
      uploading.value = false
      apply(await deps.api<TransferJob>(deps.capabilities.route('stageTransfer', { id: target.id })))
    } catch (e) {
      if (abandoned()) return
      const status = toApiError(e).status
      if (status === 413 && apiErrorDetails(e)?.reason === undefined) error.value = t('transfer.error.tooLarge')
      else if (status === 409 && job.value === null) error.value = t('transfer.error.openUploads')
      else if (apiErrorCode(e) === 'ABORTED') error.value = null
      else {
        await read().catch(() => undefined)
        if (job.value?.phase !== 'failed') fail(e, t('transfer.error.upload'))
      }
    } finally {
      if (abort === control) {
        uploading.value = false
        repeat.value = null
        abort = null
      }
    }
  }

  function stopUpload() {
    if (!uploading.value) return
    abort?.abort()
    abort = null
    uploading.value = false
    repeat.value = null
    stopped.value = true
  }

  const check = (mode: TransferMode, omitHiddenBlocks: boolean) => run(async () => {
    if (id.value === null) return
    apply(await deps.api<TransferJob>(deps.capabilities.route('checkTransferJob', { id: id.value }), { body: { mode, ...(omitHiddenBlocks ? { omitHiddenBlocks: true } : {}) } }))
    poll()
  }, t('transfer.error.check'))

  const confirm = (choice: ImportChoice) => run(async () => {
    if (id.value === null) return
    apply(await deps.api<TransferJob>(deps.capabilities.route('confirmTransferJob', { id: id.value }), { body: { conflictMode: choice.conflictMode, includeBroken: choice.includeBroken, ...(choice.conflictMode === 'overwrite' ? { removeHiddenBlocks: choice.removeHiddenBlocks } : {}) } }))
    items.value = []
    poll()
  }, t('transfer.error.confirm'))

  const cancel = () => run(async () => {
    if (id.value === null) return
    stopPolling()
    try {
      apply(await deps.api<TransferJob>(deps.capabilities.route('cancelTransferJob', { id: id.value })))
    } catch (e) {
      if (job.value !== null && isTransferRunning(job.value.phase)) poll()
      throw e
    }
    await loadProblems()
  }, t('transfer.error.cancel'))

  const retry = () => run(async () => {
    if (id.value === null) return
    apply(await deps.api<TransferJob>(deps.capabilities.route('retryTransferJob', { id: id.value })))
    items.value = []
    poll()
  }, t('transfer.error.retry'))

  async function reportPages(limit: number): Promise<TransferReportItem[]> {
    const items: TransferReportItem[] = []
    const asked = id.value
    if (asked === null) return items
    for (let offset = 0; offset < limit; offset += REPORT_PAGE) {
      const page = await deps.api<TransferReportPage>(deps.capabilities.route('readTransferReport', { id: asked }), { query: { limit: REPORT_PAGE, offset } })
      items.push(...page.items)
      if (id.value !== asked) break
      reportTotal.value = page.total
      if (offset + REPORT_PAGE >= page.total) break
    }
    return items
  }

  async function loadProblems(): Promise<void> {
    const phase = job.value?.phase
    if (phase !== 'checked' && phase !== 'finished' && phase !== 'cancelled') return
    const asked = id.value
    try {
      const found = await reportPages(REPORT_SHOWN)
      if (id.value === asked) items.value = found
    } catch (e) {
      if (id.value === asked) fail(e, t('transfer.error.report'))
    }
  }

  async function reportFile(): Promise<Blob | null> {
    const file: { blob: Blob | null } = { blob: null }
    await run(async () => {
      const items = await reportPages(Number.MAX_SAFE_INTEGER)
      file.blob = new Blob([JSON.stringify({ job: job.value, items }, null, 2)], { type: 'application/json' })
    }, t('transfer.error.reportFile'))
    return file.blob
  }

  function reset() {
    stopPolling()
    abort?.abort()
    abort = null
    uploading.value = false
    repeat.value = null
    stopped.value = false
    open = null
    track(null)
    file.value = null
    sent.value = 0
    error.value = null
    stale.value = false
    items.value = []
  }

  async function resume(): Promise<void> {
    const current = job.value
    if (current !== null && isTransferRunning(current.phase)) poll()
    else await loadProblems()
  }

  watch(() => job.value !== null && isTransferRunning(job.value.phase), (running) => {
    if (running) poll()
  })

  function onVisibility() {
    if (document.hidden) stopPolling()
    else if (!refused.value && job.value !== null && isTransferRunning(job.value.phase)) void readNow()
  }

  watch(id, answered)

  onMounted(async () => {
    document.addEventListener('visibilitychange', onVisibility, { passive: true })
    if (id.value !== null && job.value === null) {
      try {
        await read()
      } catch (e) {
        if (apiErrorCode(e) === 'NOT_FOUND') track(null)
        else fail(e, t('transfer.error.load'))
        return
      }
    }
    await resume()
  })

  onUnmounted(() => {
    stopReporting()
    disposed = true
    document.removeEventListener('visibilitychange', onVisibility)
    stopPolling()
    abort?.abort()
  })

  return { job, file, sent, uploading, repeat, stopped, stopUpload, busy, error, stale, unreachable, reading, refused, items, problems, reportTotal, step, refusal, upload, check, confirm, cancel, retry, readNow, reset, reportFile }
}
