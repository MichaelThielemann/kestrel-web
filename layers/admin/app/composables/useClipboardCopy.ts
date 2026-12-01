import type { CatalogKey } from '../i18n/define'

/**
 * A `copy(text)` that writes to the clipboard and reports the outcome as a toast with the catalogue
 * text `copiedKey` or `failedKey`; a missing clipboard counts as a failure.
 */
export function useClipboardCopy(copiedKey: CatalogKey, failedKey: CatalogKey) {
  const { t } = useT()
  const toast = useToast()

  async function copy(text: string): Promise<void> {
    if (typeof navigator.clipboard?.writeText !== 'function') {
      toast.error(t(failedKey))
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      toast.success(t(copiedKey))
    }
    catch {
      toast.error(t(failedKey))
    }
  }

  return { copy }
}
