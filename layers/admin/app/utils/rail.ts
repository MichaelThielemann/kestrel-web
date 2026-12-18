import type { InjectionKey, Ref } from 'vue'

/** Whether the admin rail shows icons only; the admin layout provides it to the rail's entries. */
export const RAIL_COLLAPSED: InjectionKey<Readonly<Ref<boolean>>> = Symbol('kestrel-rail-collapsed')
