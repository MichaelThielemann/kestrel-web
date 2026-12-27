import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { TranslationState } from '#kestrel-admin/types/api'
import { markTranslationCurrent } from '../actions/editor'
import { toastUnexpected } from '../actions/steps/notify'
import type { DisplayText } from '../utils/display-text'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from './useActionDeps'

export interface UseTranslationCurrentOptions {
  collection: string
  id: string
  locale: Ref<string>
  stale: Readonly<Ref<boolean>>
  expectedUpdatedAt: Ref<number | null | undefined>
  checkFreshness: () => void | Promise<void>
  applyState: (state: TranslationState) => void
}

/** Confirms the open translation as up to date with the primary language, without a save. */
export function useTranslationCurrent(opts: UseTranslationCurrentOptions) {
  const deps = useActionDeps()
  const marking = ref(false)
  const refused = ref<DisplayText>('')
  const refusal = computed<DisplayText>(() => (opts.stale.value ? refused.value : ''))
  watch(opts.locale, () => {
    refused.value = ''
  })
  watch(opts.stale, (stale) => {
    if (!stale) refused.value = ''
  })

  async function confirmCurrent(): Promise<void> {
    refused.value = ''
    const result = await runAction(markTranslationCurrent, {
      deps,
      collection: opts.collection,
      id: opts.id,
      locale: opts.locale.value,
      expectedUpdatedAt: opts.expectedUpdatedAt.value,
      ops: {
        setBusy: (on) => {
          marking.value = on
        },
        busy: () => marking.value,
        setError: (message) => {
          refused.value = message ?? ''
        },
      },
      onStale: opts.checkFreshness,
      onDone: opts.applyState,
    })
    toastUnexpected(deps, result)
  }

  return { marking, refusal, confirmCurrent }
}
