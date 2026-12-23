import { onUnmounted } from 'vue'

/** Where the name tab of a selected block sits: inside its top left corner, on top of it, or below it. */
export type NameTabSide = 'inside' | 'above' | 'below'

const TAB_HEIGHTS_TO_STAY_INSIDE = 3

/**
 * The side of a block's name tab: inside the top left corner of a block at least three tab heights high, else on top of
 * the block, or below it where the page has no room above. Only heights count, not where the block's content lies. The
 * tab's height grows as the preview shrinks, so the rule is the same on screen at every zoom.
 */
export function nameTabSide(blockTop: number, blockHeight: number, tabHeight: number): NameTabSide {
  if (blockHeight >= TAB_HEIGHTS_TO_STAY_INSIDE * tabHeight) return 'inside'
  return blockTop >= tabHeight ? 'above' : 'below'
}

/** A function ref for the name tab that keeps it on its side of the block, and its width in `--_tab-width` there. */
export function useNameTab(): (el: unknown) => void {
  let tab: HTMLElement | null = null
  let observer: ResizeObserver | null = null

  function place(): void {
    const block = tab?.parentElement
    if (!tab || !block) return
    const box = block.getBoundingClientRect()
    const side = nameTabSide(box.top + window.scrollY, box.height, tab.offsetHeight)
    if (side === 'inside') delete tab.dataset.side
    else tab.dataset.side = side
    block.style.setProperty('--_tab-width', `${tab.offsetWidth}px`)
  }

  function release(): void {
    observer?.disconnect()
    observer = null
    tab?.parentElement?.style.removeProperty('--_tab-width')
    tab = null
  }

  onUnmounted(release)

  return (el) => {
    const next = el instanceof HTMLElement ? el : null
    if (next === tab) return
    release()
    if (!next) return
    tab = next
    place()
    if (typeof ResizeObserver === 'undefined') return
    observer = new ResizeObserver(place)
    for (const target of [next, next.parentElement, document.documentElement]) if (target) observer.observe(target)
  }
}
