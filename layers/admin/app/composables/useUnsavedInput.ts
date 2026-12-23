import { getCurrentScope, onScopeDispose } from 'vue'
import { beforeAccountLeave } from '../utils/account-state'
import { useT } from '#kestrel-admin/composables/useT'

/** Registers the input of a form that nothing keeps, so that a reload for another account says what it loses. */
export function useUnsavedInput(isUnsaved: () => boolean): void {
  const { t } = useT()
  const stop = beforeAccountLeave(() => Promise.resolve(isUnsaved() ? [{ kind: 'lost' as const, what: t('account.change.unsaved') }] : []))
  if (getCurrentScope()) onScopeDispose(stop)
}
