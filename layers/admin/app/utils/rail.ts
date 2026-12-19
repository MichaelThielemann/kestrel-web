import type { InjectionKey, Ref } from 'vue'

/** Whether the admin rail shows icons only; the admin layout provides it to the rail's entries. */
export const RAIL_COLLAPSED: InjectionKey<Readonly<Ref<boolean>>> = Symbol('kestrel-rail-collapsed')

/** Viewport width from which a page that folds the rail (`route.meta.foldRail`) shows it as the user set it; below it the rail folds in without being stored. */
export const EDITOR_RAIL_MIN_PX = 1280
