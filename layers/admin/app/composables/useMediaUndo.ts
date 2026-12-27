import { computed, ref, shallowRef } from 'vue'
import { runAction } from '#kestrel-core/app/utils/actions'
import { emptyBulkReport, failureOf, restoreItems, trashItems, type BulkReport } from '../actions/mediaTrash'
import { toastUnexpected } from '../actions/steps/notify'
import {
  copyMessage,
  copyRetryMessages,
  restoreMessages,
  type CopyRetry,
  type RunMessage,
} from '../utils/media-removal'
import { lookUpMedia } from '../utils/media-lookup'
import { joinTexts, withMessage, type DisplayText } from '../utils/display-text'
import { mediaRunInFlight, mediaRunsSettled, notifyMediaChanged, onMediaStateRun } from './useMediaChanges'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/** How long the undo toast stays while neither hovered nor focused. */
export const UNDO_TIMEOUT_MS = 8000

/** What the view shows in place of a toast: a message and, while it can still be undone, the undo. */
export interface UndoNotice {
  type: RunMessage['type']
  message: DisplayText
  undo?: () => void
  retry?: () => void
}

/** An offer kept back while a dialog is open: its message and, where the role may restore, the undo. */
export interface HeldUndo {
  message: string
  undo?: () => void
}

type Names = ReadonlyMap<string, string>

interface PendingCopy {
  retry: CopyRetry
  names: Names
}

const asSentence = (text: DisplayText) =>
  withMessage(text, (message) => (/[.!?…]$/.test(message) ? message : `${message}.`))

const nameIn = (names: Names) => (id: string) => names.get(id) ?? id

function withoutIds(retry: CopyRetry, covered: readonly string[]): CopyRetry | null {
  const ids = retry.ids.filter((id) => !covered.includes(id))
  if (ids.length === retry.ids.length) return retry
  return ids.length ? { ...retry, ids } : null
}

/** The undo of a move to the trash, and the retry of unfinished public copies. In toasts by default; `inline` keeps both offers and the outcome in `notice` for the view to show, which a modal dialog needs because a toast outside it is out of reach. An offer made with `hold` waits in `held` for a dialog to show: `runHeld` undoes it from there, and `release` makes the usual offer once the dialog closed. The restore reloads every mounted media view, not only the one that offered it; `onRestored` then hears the ids that came back. A retry loses the ids that any later run covers, wherever it was started, waits for runs on their way, and sends only the files that are still in the state it assumes. */
export function useMediaUndo(opts: { inline: boolean; onRestored?: (fileIds: readonly string[]) => void }) {
  const deps = useActionDeps()
  const capabilities = useCapabilities()
  const toasts = useToast()
  const { t } = useT()
  const offered = ref<{ type: RunMessage['type']; message: DisplayText; undo?: () => void } | null>(null)
  const pending = shallowRef<PendingCopy[]>([])
  const held = shallowRef<HeldUndo | null>(null)

  if (opts.inline) {
    onMediaStateRun((ids) => {
      pending.value = pending.value.flatMap((entry) => {
        const retry = withoutIds(entry.retry, ids)
        return retry ? [{ ...entry, retry }] : []
      })
    })
  }

  const notice = computed<UndoNotice | null>(() => {
    const main = offered.value
    const copies = pending.value
    if (!main && !copies.length) return null
    const type = main?.type === 'error' ? 'error' : copies.length ? 'warning' : (main?.type ?? 'success')
    const texts = [
      ...(main ? [copies.length ? asSentence(main.message) : main.message] : []),
      ...copies.map(({ retry, names }, index) =>
        copyMessage(t, retry, nameIn(names), { after: index === 0 && main?.type === 'success' }),
      ),
    ]
    return {
      type,
      message: joinTexts(texts),
      ...(main?.undo ? { undo: main.undo } : {}),
      ...(copies.length
        ? {
            retry: () => {
              void retryPending()
            },
          }
        : {}),
    }
  })

  const mayRetry = (retry: CopyRetry) => capabilities.has(retry.kind === 'trash' ? 'trashMedia' : 'restoreMedia')

  async function retryPending() {
    const copies = pending.value
    pending.value = []
    for (const { retry, names } of copies) await retryCopies(retry, names)
  }

  function offerRetry(retry: CopyRetry, names: Names) {
    if (opts.inline) {
      pending.value = [...pending.value, { retry, names }]
      return
    }
    let id = 0
    const stop = onMediaStateRun((covered) => {
      const left = withoutIds(retry, covered)
      if (left === retry) return
      toasts.dismiss(id)
      if (left) offerRetry(left, names)
    })
    id = toasts.push('warning', copyMessage(t, retry, nameIn(names)), {
      timeout: 0,
      onClose: stop,
      action: {
        label: t('media.trash.copyRetry'),
        run: () => {
          void retryCopies(retry, names)
        },
      },
    })
  }

  function say(messages: RunMessage[], undo?: () => void, names: Names = new Map()) {
    const plain = messages.filter((m) => !(m.retry && mayRetry(m.retry)))
    if (opts.inline) {
      const first = plain[0]
      if (first) {
        const type = plain.some((m) => m.type === 'error') ? 'error' : first.type
        offered.value = { type, message: joinTexts(plain.map((m) => m.message)), ...(undo ? { undo } : {}) }
      }
    } else {
      for (const { type, message, timeout } of plain) {
        if (undo)
          toasts.push(type, message, { timeout: UNDO_TIMEOUT_MS, action: { label: t('media.trash.undo'), run: undo } })
        else toasts[type](message, timeout)
      }
    }
    for (const { retry } of messages) if (retry && mayRetry(retry)) offerRetry(retry, names)
  }

  function offer(message: string, ids: readonly string[], names: Names, opts: { hold?: boolean } = {}) {
    const undo =
      ids.length && capabilities.has('restoreMedia')
        ? () => {
            void run(ids, names)
          }
        : undefined
    if (opts.hold) held.value = { message, ...(undo ? { undo } : {}) }
    else say([{ type: 'success', message }], undo)
  }

  function release() {
    const waiting = held.value
    held.value = null
    if (waiting) say([{ type: 'success', message: waiting.message }], waiting.undo)
  }

  function runHeld() {
    const waiting = held.value
    held.value = null
    waiting?.undo?.()
  }

  async function run(ids: readonly string[], names: Names, copies = false) {
    offered.value = null
    const reported: { report?: BulkReport } = {}
    const r = await runAction(restoreItems, {
      deps,
      ids,
      refresh: () => notifyMediaChanged({ restored: ids }),
      report: (report) => {
        reported.report = report
      },
    })
    toastUnexpected(deps, r)
    const report = (r.ok ? r.result : undefined) ?? reported.report
    if (!report) return
    say(
      copies ? copyRetryMessages(t, report, nameIn(names), 'restore') : restoreMessages(t, report, nameIn(names)),
      undefined,
      names,
    )
    if (report.done.length) opts.onRestored?.(report.done)
  }

  async function applying(retry: CopyRetry): Promise<CopyRetry | null> {
    if (!capabilities.has('listMedia')) return retry
    const live = new Set(
      (await lookUpMedia(deps.api, capabilities.route('listMedia'), retry.ids)).map((item) => item.id),
    )
    return withoutIds(
      retry,
      retry.ids.filter((id) => live.has(id) === (retry.kind === 'trash')),
    )
  }

  async function retryCopies(offeredRetry: CopyRetry, names: Names) {
    offered.value = null
    const rest: { retry: CopyRetry | null } = { retry: offeredRetry }
    const stop = onMediaStateRun((ids) => {
      rest.retry &&= withoutIds(rest.retry, ids)
    })
    try {
      while (rest.retry) {
        await mediaRunsSettled(rest.retry.ids)
        if (!rest.retry) break
        const found = await applying(rest.retry)
        rest.retry &&=
          found &&
          withoutIds(
            rest.retry,
            rest.retry.ids.filter((id) => !found.ids.includes(id)),
          )
        if (!rest.retry || !mediaRunInFlight(rest.retry.ids)) break
      }
    } catch (e) {
      const failure = failureOf(e)
      const failed = (rest.retry?.ids ?? []).map((id) => ({ id, ...failure }))
      if (failed.length)
        say(copyRetryMessages(t, { ...emptyBulkReport(), failed }, nameIn(names), offeredRetry.kind), undefined, names)
      return
    } finally {
      stop()
    }
    const retry = rest.retry
    if (!retry) {
      say([{ type: 'info', message: t('media.trash.copyRetryStale') }])
      return
    }
    if (retry.kind === 'restore') {
      await run(retry.ids, names, true)
      return
    }
    const reported: { report?: BulkReport } = {}
    const r = await runAction(trashItems, {
      deps,
      fileIds: retry.ids,
      folderPaths: [],
      report: (report) => {
        reported.report = report
      },
    })
    toastUnexpected(deps, r)
    const report = (r.ok ? r.result : undefined) ?? reported.report
    if (report) say(copyRetryMessages(t, report, nameIn(names), 'trash'), undefined, names)
  }

  function clearOffer() {
    offered.value = null
    held.value = null
  }

  function dismiss() {
    clearOffer()
    pending.value = []
  }

  return { notice, held, offer, release, runHeld, clearOffer, dismiss, say }
}
