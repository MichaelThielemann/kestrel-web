import { ref, shallowRef } from 'vue'
import { runAction } from '#kestrel-core/app/utils/actions'
import { restoreItems, trashItems, type BulkReport } from '../actions/mediaTrash'
import { toastUnexpected } from '../actions/steps/notify'
import { copyRetryMessages, restoreMessages, type CopyRetry, type RunMessage } from '../utils/media-removal'
import { joinTexts, type DisplayText } from '../utils/display-text'
import { notifyMediaChanged } from './useMediaChanges'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/** How long the undo toast stays while neither hovered nor focused. */
export const UNDO_TIMEOUT_MS = 8000

/** What the view shows in place of a toast: a message and, while it can still be undone, the undo. */
export interface UndoNotice { type: RunMessage['type']; message: DisplayText; undo?: () => void; retry?: () => void }

/** An offer kept back while a dialog is open: its message and, where the role may restore, the undo. */
export interface HeldUndo { message: string; undo?: () => void }

/** The undo of a move to the trash. In a toast by default; `inline` keeps the offer and the outcome in `notice` for the view to show, which a modal dialog needs because a toast outside it is out of reach. An offer made with `hold` waits in `held` for a dialog to show: `runHeld` undoes it from there, and `release` makes the usual offer once the dialog closed. The restore reloads every mounted media view, not only the one that offered it; `onRestored` then hears the ids that came back. */
export function useMediaUndo(opts: { inline: boolean; onRestored?: (fileIds: readonly string[]) => void }) {
  const deps = useActionDeps()
  const capabilities = useCapabilities()
  const toasts = useToast()
  const { t } = useT()
  const notice = ref<UndoNotice | null>(null)
  const held = shallowRef<HeldUndo | null>(null)

  function retryOf(retry: CopyRetry | undefined, names: ReadonlyMap<string, string>): (() => void) | undefined {
    return retry && capabilities.has(retry.kind === 'trash' ? 'trashMedia' : 'restoreMedia') ? () => { void retryCopies(retry, names) } : undefined
  }

  function say(messages: RunMessage[], undo?: () => void, names: ReadonlyMap<string, string> = new Map()) {
    if (!messages.length) return
    if (opts.inline) {
      const type = messages.some((m) => m.type === 'error') ? 'error' : (messages[0]?.type ?? 'success')
      const retry = messages.map((m) => retryOf(m.retry, names)).find((run) => run !== undefined)
      notice.value = { type, message: joinTexts(messages.map((m) => m.message)), ...(undo ? { undo } : {}), ...(retry ? { retry } : {}) }
      return
    }
    for (const { type, message, timeout, retry } of messages) {
      const again = retryOf(retry, names)
      if (again) toasts.push(type, message, { timeout: 0, action: { label: t('media.trash.copyRetry'), run: again } })
      else if (undo) toasts.push(type, message, { timeout: UNDO_TIMEOUT_MS, action: { label: t('media.trash.undo'), run: undo } })
      else toasts[type](message, timeout)
    }
  }

  function offer(message: string, ids: readonly string[], names: ReadonlyMap<string, string>, opts: { hold?: boolean } = {}) {
    const undo = ids.length && capabilities.has('restoreMedia') ? () => { void run(ids, names) } : undefined
    if (opts.hold) held.value = { message, ...(undo ? { undo } : {}) }
    else say([{ type: 'success', message }], undo)
  }

  function release() {
    const offered = held.value
    held.value = null
    if (offered) say([{ type: 'success', message: offered.message }], offered.undo)
  }

  function runHeld() {
    const offered = held.value
    held.value = null
    offered?.undo?.()
  }

  async function run(ids: readonly string[], names: ReadonlyMap<string, string>, copies = false) {
    notice.value = null
    const reported: { report?: BulkReport } = {}
    const r = await runAction(restoreItems, {
      deps, ids, refresh: () => notifyMediaChanged({ restored: ids }), report: (report) => { reported.report = report },
    })
    toastUnexpected(deps, r)
    const report = (r.ok ? r.result : undefined) ?? reported.report
    if (!report) return
    const nameOf = (id: string) => names.get(id) ?? id
    say(copies ? copyRetryMessages(t, report, nameOf, 'restore') : restoreMessages(t, report, nameOf), undefined, names)
    if (report.done.length) opts.onRestored?.(report.done)
  }

  async function retryCopies(retry: CopyRetry, names: ReadonlyMap<string, string>) {
    if (retry.kind === 'restore') {
      await run(retry.ids, names, true)
      return
    }
    notice.value = null
    const reported: { report?: BulkReport } = {}
    const r = await runAction(trashItems, {
      deps, fileIds: retry.ids, folderPaths: [], report: (report) => { reported.report = report },
    })
    toastUnexpected(deps, r)
    const report = (r.ok ? r.result : undefined) ?? reported.report
    if (report) say(copyRetryMessages(t, report, (id) => names.get(id) ?? id, 'trash'), undefined, names)
  }

  function dismiss() {
    notice.value = null
    held.value = null
  }

  return { notice, held, offer, release, runHeld, dismiss, say }
}
