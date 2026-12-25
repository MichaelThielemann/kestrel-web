import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { FAILURE_TOAST_MS } from '../actions/steps/notify'
import type { ActionDeps } from '../actions/types'
import { partsOf, type DisplayText } from '../utils/display-text'
import { MEDIA_TEXTS, mediaTextLabels, type MediaMetaFields } from '../utils/media-meta'

/**
 * A message about input for a file that was not stored and whose view is left. It stays until it is closed and hands
 * out the typed texts to copy, labelled by field and language where there are several; when they cannot be copied, it
 * comes back with the texts to select.
 */
export function useLeftInputToast(deps: ActionDeps) {
  const { locales } = useContentLocales()
  const { copy } = useClipboardCopy('mediaConflict.copied', 'mediaConflict.copyFailed')

  function linesOfTexts(locale: string, texts: MediaMetaFields): string[] {
    const typed = MEDIA_TEXTS.flatMap((field) => (texts[field] ? [{ field, text: texts[field] }] : []))
    if (typed.length < 2) return typed.map(({ text }) => text)
    const labels = mediaTextLabels(deps.t, locales.value.length > 1 ? locale : undefined)
    return typed.map(({ field, text }) => `${labels[field]}: ${text}`)
  }

  function show(message: DisplayText, tone: 'warning' | 'error', lines: readonly string[]): void {
    const { t, toast } = deps
    const offer = tone === 'warning' ? toast.warningWithAction : toast.errorWithAction
    if (!lines.length || !offer) {
      (tone === 'warning' ? toast.warning ?? toast.error : toast.error)(message, FAILURE_TOAST_MS)
      return
    }
    async function handOut(): Promise<void> {
      if (!(await copy(lines.join('\n')))) show({ ...partsOf(message), lines }, tone, lines)
    }
    offer(message, { label: t('mediaConflict.copy'), run: () => { void handOut() } }, FAILURE_TOAST_MS)
  }

  return { tell: (message: DisplayText, tone: 'warning' | 'error', locale: string, texts: MediaMetaFields) => show(message, tone, linesOfTexts(locale, texts)) }
}
