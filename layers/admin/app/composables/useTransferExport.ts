import { onUnmounted, ref } from 'vue'
import { apiErrorCode, apiErrorDetails, apiErrorStatus, toApiError } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay, outcomeWords, withOwnFix, type OutcomeWords } from '../utils/api-failure'
import { compactText, withMessage, type DisplayText } from '../utils/display-text'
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

/** Whether the chosen collections have block fields hidden blocks can be left out of, or `unknown` when asking failed. */
export type HiddenBlocks = 'omittable' | 'none' | 'unknown'

const POLL_MS = 1500
const POLL_MAX_MS = 30_000
const DESCRIBE_MS = 250
const PATIENCE_MS = 3000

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
  const unreachable = ref<DisplayText | null>(null)
  const reading = ref(false)
  const refused = ref(false)
  let failures = 0
  const hiddenBlocks = ref<HiddenBlocks>('none')
  const asking = ref(false)
  const unanswered = ref<DisplayText | null>(null)
  let omitRefused = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let describeTimer: ReturnType<typeof setTimeout> | null = null
  let described = 0
  let asked: ExportChoice | null = null
  let answering: Promise<void> = Promise.resolve()
  let disposed = false

  function stopPolling() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function answered() {
    failures = 0
    unreachable.value = null
    refused.value = false
  }

  function poll() {
    stopPolling()
    if (disposed || job.value === null || refused.value || !isTransferRunning(job.value.phase)) return
    const current = job.value.id
    timer = setTimeout(
      () => {
        void tick(current)
      },
      Math.min(POLL_MS * 2 ** failures, POLL_MAX_MS),
    )
  }

  function readFailed(e: unknown) {
    if (apiErrorCode(e) === 'NOT_FOUND') {
      reset()
      error.value = compactText({ message: t('transfer.export.gone'), fix: t('transfer.export.gone.fix') })
      return
    }
    failures += 1
    refused.value = apiErrorStatus(e) === 403
    const said = apiErrorDisplay(t, e, t('transfer.error.exportState'))
    if (refused.value) unreachable.value = said
    else if (failures > 1)
      unreachable.value = withMessage(said, (message) => `${message} ${t('transfer.error.retrying')}`)
  }

  async function tick(current: string) {
    const asked = job.value
    if (asked?.id !== current) return
    reading.value = true
    try {
      const answer = await deps.api<TransferExportJob>(deps.capabilities.route('readTransferExport', { id: current }), {
        background: true,
      })
      if (job.value !== asked) return
      answered()
      job.value = answer
    } catch (e) {
      if (disposed || job.value !== asked) return
      readFailed(e)
    } finally {
      reading.value = false
    }
    poll()
  }

  function readNow(): Promise<void> {
    stopPolling()
    return job.value === null ? Promise.resolve() : tick(job.value.id)
  }

  function fail(e: unknown, lead: string, outcome: OutcomeWords | null) {
    const details = apiErrorDetails(e)
    const reason = details?.reason
    foreign.value = reason === 'creator'
    omitRefused = reason === 'omit-hidden-blocks'
    if (typeof reason === 'string' && (reason !== 'phase' || details?.phase === 'cancelled')) {
      error.value = transferFailedDisplay(t, e, lead, transferRequestText(reason, t, areaOf, 'export', details))
    } else error.value = apiErrorDisplay(t, e, lead, outcome ?? undefined)
  }

  async function start(choice: ExportChoice) {
    if (busy.value) return
    busy.value = true
    error.value = null
    answered()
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
    error.value = null
    stopPolling()
    try {
      job.value = await deps.api<TransferExportJob>(
        deps.capabilities.route('cancelTransferExport', { id: job.value.id }),
      )
      answered()
    } catch (e) {
      fail(e, t('transfer.error.cancel'), outcomeWords(t, 'exportCancel'))
      poll()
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

  async function askHiddenBlocks(choice: ExportChoice, round: number) {
    try {
      const answer = await deps.api<TransferExportDescription>(deps.capabilities.route('describeTransferExport'), {
        body: exportBody({ ...choice, omitHiddenBlocks: false }),
        background: true,
      })
      if (round !== described) return
      hiddenBlocks.value = Object.keys(answer.omittableBlockFields).length > 0 ? 'omittable' : 'none'
      unanswered.value = null
    } catch (e) {
      if (round !== described) return
      hiddenBlocks.value = 'unknown'
      unanswered.value = withOwnFix(
        apiErrorDisplay(t, e, t('transfer.error.describe')),
        toApiError(e),
        t('transfer.error.describe.fix'),
      )
    }
    asking.value = false
  }

  function ask(choice: ExportChoice) {
    describeTimer = null
    answering = askHiddenBlocks(choice, described)
  }

  function forgetOmitRefusal() {
    if (omitRefused) error.value = null
    omitRefused = false
  }

  function describe(choice: ExportChoice | null) {
    if (describeTimer !== null) clearTimeout(describeTimer)
    describeTimer = null
    described += 1
    asked = choice
    asking.value = false
    if (choice === null) return
    if (!deps.capabilities.has('describeTransferExport')) {
      hiddenBlocks.value = 'none'
      return
    }
    forgetOmitRefusal()
    asking.value = true
    describeTimer = setTimeout(() => ask(choice), DESCRIBE_MS)
  }

  function describeAgain() {
    if (asked === null || asking.value) return answering
    forgetOmitRefusal()
    asking.value = true
    described += 1
    ask(asked)
    return answering
  }

  async function settled() {
    if (describeTimer !== null && asked !== null) {
      clearTimeout(describeTimer)
      ask(asked)
    }
    if (!asking.value) return
    let patience: ReturnType<typeof setTimeout> | undefined
    await Promise.race([
      answering,
      new Promise<void>((resolve) => {
        patience = setTimeout(resolve, PATIENCE_MS)
      }),
    ])
    clearTimeout(patience)
  }

  function reset() {
    stopPolling()
    answered()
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
    unreachable,
    reading,
    refused,
    readNow,
    hiddenBlocks,
    asking,
    unanswered,
    start,
    cancel,
    download,
    reset,
    describe,
    describeAgain,
    settled,
    saveBlob,
  }
}
