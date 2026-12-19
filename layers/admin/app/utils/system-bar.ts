import type { InjectionKey, ShallowRef } from 'vue'

/** What a System panel offers the bar above it: whether the account may create an entry, and the dialog that does. */
export interface CreatePanel {
  readonly canCreate: boolean
  openCreate: () => void
}

/** The slot of the System page in which the panel on show registers itself for the bar. */
export const CREATE_PANEL: InjectionKey<ShallowRef<CreatePanel | null>> = Symbol('kestrel-system-create-panel')
