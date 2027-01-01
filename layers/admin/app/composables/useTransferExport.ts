import { onUnmounted, ref } from 'vue'
import { apiErrorDetails, apiErrorStatus, toApiError } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay, outcomeWords, sessionExpiredParts, withOwnFix, type OutcomeWords } from '../utils/api-failure'
import { compactText, withMessage, type DisplayText } from '../utils/display-text'
import type { TransferExportDescription, TransferExportJob } from '../types/api'
import { isSignedOut, isTransferRunning, transferFailedDisplay, transferRequestText } from '../utils/transfer'
import { useActionDeps } from './useActionDeps'
import { useTransferPoller } from './useTransferPoller'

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
  const expected = ref(false)
  let omitRefused = false
  const hiddenBlocks = ref<HiddenBlocks>('none')
  const asking = ref(false)
  const unanswered = ref<DisplayText | null>(null)
  let describeTimer: ReturnType<typeof setTimeout> | null = null
  let described = 0
  let asked: ExportChoice | null = null
  let answering: Promise<void> = Promise.resolve()
  let disposed = false

  function say(text: DisplayText | null, refusal: 'foreign' | 'omit' | null = null) {
    error.value = text
    expected.value = refusal !== null
    omitRefused = refusal === 'omit'
  }

  const runs = () => job.value !== null && isTransferRunning(job.value.phase)

  async function read() {
    const held = job.value
    if (held === null) return
    try {
      const answer = await poller.within((signal) =>
        deps.api<TransferExportJob>(deps.capabilities.route('readTransferExport', { id: held.id }), {
          background: true,
          signal,
        }),
      )
      if (job.value === held) job.value = answer
    } catch (e) {
      if (job.value === held) throw e
    }
  }

  function unreadable(e: unknown): DisplayText {
    const said = apiErrorDisplay(t, e, t('transfer.error.exportState'))
    if (apiErrorStatus(e) !== 403) return said
    if (apiErrorDetails(e)?.reason === 'creator')
      return compactText(transferRequestText('creator', t, areaOf, 'export'))
    return withOwnFix(said, toApiError(e), t('transfer.error.exportState.forbidden.fix'))
  }

  const poller = useTransferPoller(t, {
    id: () => job.value?.id ?? null,
    runs,
    read,
    said: unreadable,
    gone() {
      reset()
      say(compactText({ message: t('transfer.export.gone'), fix: t('transfer.export.gone.fix') }))
    },
    ended: () => say(null),
    refuse: () => say(null),
  })

  function follow() {
    if (runs()) poller.poll()
  }

  function fail(e: unknown, lead: string, outcome: OutcomeWords | null) {
    const details = apiErrorDetails(e)
    const reason = details?.reason
    const refusal = reason === 'creator' ? 'foreign' : reason === 'omit-hidden-blocks' ? 'omit' : null
    if (refusal === 'omit') unanswered.value = null
    if (typeof reason === 'string' && (reason !== 'phase' || details?.phase === 'cancelled')) {
      say(transferFailedDisplay(t, e, lead, transferRequestText(reason, t, areaOf, 'export', details)), refusal)
    } else say(apiErrorDisplay(t, e, lead, outcome ?? undefined), refusal)
  }

  async function start(choice: ExportChoice) {
    if (busy.value || disposed) return
    busy.value = true
    say(null)
    poller.answered()
    try {
      job.value = await deps.api<TransferExportJob>(deps.capabilities.route('startTransferExport'), {
        body: exportBody(choice),
      })
      follow()
    } catch (e) {
      fail(e, t('transfer.error.exportStart'), outcomeWords(t, 'exportStart'))
    } finally {
      busy.value = false
    }
  }

  async function cancel() {
    if (job.value === null || busy.value) return
    busy.value = true
    say(null)
    poller.stop()
    try {
      job.value = await deps.api<TransferExportJob>(
        deps.capabilities.route('cancelTransferExport', { id: job.value.id }),
      )
      poller.answered()
    } catch (e) {
      fail(e, t('transfer.error.cancel'), outcomeWords(t, 'exportCancel'))
      follow()
    } finally {
      busy.value = false
    }
  }

  async function download() {
    const current = job.value
    if (current === null || busy.value) return
    busy.value = true
    say(null)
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
        changesNothing: true,
      })
      if (round !== described) return
      hiddenBlocks.value = Object.keys(answer.omittableBlockFields).length > 0 ? 'omittable' : 'none'
      unanswered.value = null
      if (hiddenBlocks.value === 'none') forgetOmitRefusal()
    } catch (e) {
      if (round !== described) return
      hiddenBlocks.value = 'unknown'
      const said = isSignedOut(e) ? sessionExpiredParts(t) : apiErrorDisplay(t, e, t('transfer.error.describe'))
      const failure = withOwnFix(said, toApiError(e), t('transfer.error.describe.fix'))
      unanswered.value = omitRefused
        ? null
        : withMessage(failure, (message) => `${message} ${t('transfer.error.describe.start')}`)
    }
    asking.value = false
  }

  function ask(choice: ExportChoice) {
    describeTimer = null
    answering = askHiddenBlocks(choice, described)
  }

  function forgetOmitRefusal() {
    if (omitRefused) say(null)
  }

  function describe(choice: ExportChoice | null) {
    if (describeTimer !== null) clearTimeout(describeTimer)
    describeTimer = null
    described += 1
    asked = null
    asking.value = false
    forgetOmitRefusal()
    const asks = choice !== null && choice.content.length > 0 && deps.capabilities.has('describeTransferExport')
    if (!asks) {
      unanswered.value = null
      if (choice !== null) hiddenBlocks.value = 'none'
      return
    }
    asked = choice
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
    poller.stop()
    poller.answered()
    job.value = null
    say(null)
    downloaded.value = 0
    saved.value = false
  }

  onUnmounted(() => {
    disposed = true
    if (describeTimer !== null) clearTimeout(describeTimer)
    described += 1
  })

  return {
    job,
    busy,
    downloaded,
    saved,
    error,
    expected,
    unreachable: poller.unreachable,
    reading: poller.reading,
    refused: poller.refused,
    signedOut: poller.signedOut,
    readNow: poller.readNow,
    hiddenBlocks,
    asking,
    unanswered,
    forgetOmitRefusal,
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
