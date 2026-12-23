import { getCurrentScope, onScopeDispose } from 'vue'
import { beforeAccountLeave } from '../utils/account-state'
import { useT } from '#kestrel-admin/composables/useT'

/**
 * Registers the input of a form that nothing keeps, so that a reload for another account says what it loses. The
 * returned function asks before the form is closed with such input, and says whether it may close.
 */
export function useUnsavedInput(isUnsaved: () => boolean): () => boolean {
  const { t } = useT()
  const stop = beforeAccountLeave(() => Promise.resolve(isUnsaved() ? [{ kind: 'lost' as const, what: t('account.change.unsaved') }] : []))
  if (getCurrentScope()) onScopeDispose(stop)
  return () => !isUnsaved() || confirm(t('editor.discardConfirm'))
}
