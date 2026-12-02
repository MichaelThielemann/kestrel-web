import type { InjectionKey, Ref } from 'vue'
import { inject, ref } from 'vue'

/** Whether the form below shows a record its reader may not change. Dialogs reset it to `false` for their own content. */
export const viewOnlyKey: InjectionKey<Ref<boolean>> = Symbol('kestrel-view-only')

export function useViewOnly(): Ref<boolean> {
  return inject(viewOnlyKey, ref(false))
}
