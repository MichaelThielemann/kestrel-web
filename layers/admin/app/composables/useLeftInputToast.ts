import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { FAILURE_TOAST_MS } from '../actions/steps/notify'
import type { ActionDeps } from '../actions/types'
import { linesOf, partsOf, type DisplayText } from '../utils/display-text'
import { mediaInputLines, type MediaInput } from '../utils/media-meta'

/**
 * A message about input for a file that was not stored and whose view is left. It stays until it is closed and copies
 * every field of the input with its label; when the browser refuses the clipboard, it lists the fields to select.
 */
export function useLeftInputToast(deps: ActionDeps) {
  const { locales } = useContentLocales()
  const { copy } = useClipboardCopy(null, 'mediaConflict.copyFailed')

  function tell(message: DisplayText, tone: 'warning' | 'error', input: MediaInput, locale: string): void {
    const { t, toast } = deps
    const lines = mediaInputLines(t, input, locales.value.length > 1 ? locale : undefined)
    const listed = { ...partsOf(message), lines: [...linesOf(message), ...lines] }
    const offer = tone === 'warning' ? toast.warningWithAction : toast.errorWithAction
    if (offer) {
      const run = async () => ((await copy(lines.join('\n'))) ? null : listed)
      offer(message, { label: t('mediaConflict.copy'), done: t('mediaConflict.copied'), run }, FAILURE_TOAST_MS)
    } else (tone === 'warning' ? (toast.warning ?? toast.error) : toast.error)(listed, FAILURE_TOAST_MS)
  }

  return { tell }
}
