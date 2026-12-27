import { onUnmounted, ref } from 'vue'
import { apiErrorDetails } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay, outcomeWords, type OutcomeWords } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import type { TransferExportDescription, TransferExportJob } from '../types/api'
import { isTransferRunning, transferFailedDisplay, transferRequestText } from '../utils/transfer'
import { useActionDeps } from './useActionDeps'

/** What an export takes: the collections, whether media and users go along, the locales (all when empty) and whether hidden blocks are left out. */
export interface ExportChoice {
  content: string[]
  media: boolean
  users: boolean
  locales: string[]
  omitHiddenBlocks: boolean
}

const POLL_MS = 1500
const DESCRIBE_MS = 250

function exportBody(choice: ExportChoice) {
  return {
    ...(choice.content.length > 0 ? { content: choice.content } : {}),
    ...(choice.media ? { media: true } : {}),
    ...(choice.users ? { users: true } : {}),
    ...(choice.locales.length > 0 ? { locales: choice.locales } : {}),
    ...(choice.omitHiddenBlocks ? { omitHiddenBlocks: true } : {}),
  }
}

function saveBlob(blob: Blob, name: string) {
  if (!import.meta.client) return
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** An export of the site: started with a choice, followed until it is packed, then downloaded part by part as one file. */
export function useTransferExport(areaOf: (area: string) => string) {
  const deps = useActionDeps()
  const t = deps.t
  const job = ref<TransferExportJob | null>(null)
  const busy = ref(false)
  const downloaded = ref(0)
  const saved = ref(false)
  const error = ref<DisplayText | null>(null)
  const foreign = ref(false)
  const omittable = ref<TransferExportDescription['omittableBlockFields']>({})
  let timer: ReturnType<typeof setTimeout> | null = null
  let describeTimer: ReturnType<typeof setTimeout> | null = null
  let described = 0
  let waiting: ExportChoice | null = null
  let answering: Promise<void> = Promise.resolve()
  let disposed = false

  function stopPolling() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function poll() {
    stopPolling()
    if (disposed || job.value === null) return
    const current = job.value.id
    timer = setTimeout(() => {
      void tick(current)
    }, POLL_MS)
  }

  async function tick(current: string) {
    const asked = job.value
    if (asked?.id !== current) return
    let answer: TransferExportJob
    try {
      answer = await deps.api<TransferExportJob>(deps.capabilities.route('readTransferExport', { id: current }), {
        background: true,
      })
    } catch (e) {
      if (job.value === asked) error.value = apiErrorDisplay(t, e, t('transfer.error.load'))
      return
    }
    if (job.value !== asked) return
    job.value = answer
    if (isTransferRunning(answer.phase)) poll()
  }

  function fail(e: unknown, lead: string, outcome: OutcomeWords | null) {
    const details = apiErrorDetails(e)
    const reason = details?.reason
    foreign.value = reason === 'creator'
    if (typeof reason === 'string' && (reason !== 'phase' || details?.phase === 'cancelled')) {
      error.value = transferFailedDisplay(t, e, lead, transferRequestText(reason, t, areaOf, 'export', details))
    } else error.value = apiErrorDisplay(t, e, lead, outcome ?? undefined)
  }

  async function start(choice: ExportChoice) {
    if (busy.value) return
    busy.value = true
    error.value = null
    try {
      job.value = await deps.api<TransferExportJob>(deps.capabilities.route('startTransferExport'), {
        body: exportBody(choice),
      })
      poll()
    } catch (e) {
      fail(e, t('transfer.error.exportStart'), outcomeWords(t, 'exportStart'))
    } finally {
      busy.value = false
    }
  }

  async function cancel() {
    if (job.value === null || busy.value) return
    busy.value = true
    stopPolling()
    try {
      job.value = await deps.api<TransferExportJob>(
        deps.capabilities.route('cancelTransferExport', { id: job.value.id }),
      )
    } catch (e) {
      fail(e, t('transfer.error.cancel'), outcomeWords(t, 'exportCancel'))
    } finally {
      busy.value = false
    }
  }

  async function download() {
    const current = job.value
    if (current === null || busy.value) return
    busy.value = true
    error.value = null
    downloaded.value = 0
    try {
      const parts: Blob[] = []
      for (let part = 0; part < current.parts; part += 1) {
        parts.push(
          await deps.api<Blob>(deps.capabilities.route('downloadTransferExport', { id: current.id }), {
            query: { part },
            responseType: 'blob',
          }),
        )
        downloaded.value = part + 1
      }
      saveBlob(
        new Blob(parts, { type: 'application/zip' }),
        `kestrel-export-${new Date().toISOString().slice(0, 10)}.zip`,
      )
      saved.value = true
    } catch (e) {
      fail(e, t('transfer.error.download'), null)
    } finally {
      busy.value = false
    }
  }

  async function askOmittable(choice: ExportChoice, round: number) {
    try {
      const answer = await deps.api<TransferExportDescription>(deps.capabilities.route('describeTransferExport'), {
        body: exportBody({ ...choice, omitHiddenBlocks: false }),
        background: true,
      })
      if (round === described) omittable.value = answer.omittableBlockFields
    } catch {
      if (round === described) omittable.value = {}
    }
  }

  function ask(choice: ExportChoice) {
    describeTimer = null
    waiting = null
    answering = askOmittable(choice, described)
  }

  function describe(choice: ExportChoice | null) {
    if (describeTimer !== null) clearTimeout(describeTimer)
    describeTimer = null
    described += 1
    waiting = null
    omittable.value = {}
    if (choice === null || !deps.capabilities.has('describeTransferExport')) {
      omittable.value = {}
      return
    }
    waiting = choice
    describeTimer = setTimeout(() => ask(choice), DESCRIBE_MS)
  }

  async function settled() {
    if (describeTimer !== null && waiting !== null) {
      clearTimeout(describeTimer)
      ask(waiting)
    }
    await answering
  }

  function reset() {
    stopPolling()
    job.value = null
    error.value = null
    downloaded.value = 0
    saved.value = false
  }

  onUnmounted(() => {
    disposed = true
    stopPolling()
    if (describeTimer !== null) clearTimeout(describeTimer)
    described += 1
  })

  return {
    job,
    busy,
    downloaded,
    saved,
    error,
    foreign,
    omittable,
    start,
    cancel,
    download,
    reset,
    describe,
    settled,
    saveBlob,
  }
}
