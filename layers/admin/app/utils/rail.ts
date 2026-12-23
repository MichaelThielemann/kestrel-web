import type { InjectionKey, Ref } from 'vue'

/** Whether the admin rail shows icons only; the admin layout provides it to the rail's entries. */
export const RAIL_COLLAPSED: InjectionKey<Readonly<Ref<boolean>>> = Symbol('kestrel-rail-collapsed')

/** Viewport width from which a page that folds the rail (`route.meta.foldRail`) shows it as the user set it; below it the rail folds in without being stored. */
export const EDITOR_RAIL_MIN_PX = 1280

/** Width of the expanded admin rail in pixels: the standard, the range it can be resized in and the step of the arrow keys. */
export const RAIL_WIDTH = { standard: 208, min: 176, max: 320, step: 16 } as const

/** The rail width nearest to `px` inside the resizable range, in whole pixels. */
export function clampRailWidth(px: number): number {
  return Math.round(Math.min(RAIL_WIDTH.max, Math.max(RAIL_WIDTH.min, px)))
}
