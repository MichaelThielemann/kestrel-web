import { getCurrentScope, onScopeDispose } from 'vue'
import { beforeAccountLeave } from '../utils/account-state'
import { inputQuestion } from '../utils/questions'
import { useConfirmQuestion } from './useConfirmQuestion'
import { useUnsavedGuard, type UnsavedGuardOptions } from './useUnsavedGuard'
import { useT } from '#kestrel-admin/composables/useT'

export interface UnsavedInputOptions extends Pick<UnsavedGuardOptions, 'updateDrops'> {
  /** Also asks before a navigation or the closing of the tab drops the input. */
  guard?: boolean
}

/**
 * Registers the input of a form that nothing keeps, so that a reload for another account says what it loses. The
 * returned function asks before the form is closed with such input, and says whether it may close.
 */
export function useUnsavedInput(isUnsaved: () => boolean, options: UnsavedInputOptions = {}): () => Promise<boolean> {
  const { t } = useT()
  const ask = useConfirmQuestion()
  const stop = beforeAccountLeave(() =>
    Promise.resolve(isUnsaved() ? [{ kind: 'lost' as const, what: t('account.change.unsaved') }] : []),
  )
  if (getCurrentScope()) onScopeDispose(stop)
  if (options.guard) useUnsavedGuard(isUnsaved, () => inputQuestion(t), { updateDrops: options.updateDrops })
  return async () => !isUnsaved() || ask(inputQuestion(t))
}
