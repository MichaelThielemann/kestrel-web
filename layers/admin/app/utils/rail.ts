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

const RAIL_STOPS = [176, 208, 264, 320] as const

/** The widest the rail is shown in a viewport of `viewport` px: a third of it, inside the resizable range. */
export function railWidthLimit(viewport: number): number {
  return clampRailWidth(Math.floor(viewport / 3))
}

/** The width a click on the resize handle goes to from the `shown` one, inside `limit`. */
export function nextRailStop(shown: number, limit: number): number {
  if (shown >= limit) return RAIL_WIDTH.min
  return Math.min(RAIL_STOPS.find((stop) => stop > shown) ?? RAIL_WIDTH.min, limit)
}
