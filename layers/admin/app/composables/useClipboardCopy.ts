import type { CatalogKey } from '../i18n/define'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/**
 * A `copy(text)` that writes to the clipboard and reports the outcome as a toast with the catalogue
 * text `copiedKey` or `failedKey`; a missing clipboard counts as a failure. It resolves to whether the text was copied.
 * With `null` for `copiedKey` the caller confirms a copied text itself.
 */
export function useClipboardCopy(copiedKey: CatalogKey | null, failedKey: CatalogKey) {
  const { t } = useT()
  const toast = useToast()

  async function copy(text: string): Promise<boolean> {
    if (typeof navigator.clipboard?.writeText !== 'function') {
      toast.error(t(failedKey))
      return false
    }
    try {
      await navigator.clipboard.writeText(text)
      if (copiedKey !== null) toast.success(t(copiedKey))
      return true
    }
    catch {
      toast.error(t(failedKey))
      return false
    }
  }

  return { copy }
}
