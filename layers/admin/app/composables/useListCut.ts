import { watch, type Ref } from 'vue'
import { cutHeight } from '../utils/list-cut'

function lineMiddles(list: HTMLElement, limit: number): number[] {
  const origin = list.getBoundingClientRect().top + list.clientTop - list.scrollTop
  const range = document.createRange()
  const middles: number[] = []
  for (const row of list.querySelectorAll('[role="option"]')) {
    if (row.getBoundingClientRect().top - origin > limit) break
    const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      range.selectNodeContents(texts.currentNode)
      for (const box of range.getClientRects()) if (box.height > 0) middles.push((box.top + box.bottom) / 2 - origin)
    }
  }
  return middles
}

function cut(list: HTMLElement): void {
  const { scrollTop } = list
  list.style.maxBlockSize = ''
  const limit = list.clientHeight
  const height = cutHeight(list.scrollHeight, limit, () => lineMiddles(list, limit))
  if (height === undefined) return
  list.style.maxBlockSize = `${height}px`
  if (list.scrollTop !== scrollTop) list.scrollTop = scrollTop
  const focused = document.activeElement
  if (focused !== null && list.contains(focused)) focused.scrollIntoView({ block: 'nearest' })
}

/**
 * Ends a scrolling list of `role="option"` rows inside a line of text when it holds more than its `max-block-size`
 * shows. The rows are measured, so names that wrap count with their real height; `options` names what changes them.
 */
export function useListCut(target: Readonly<Ref<HTMLElement | null>>, options: () => unknown): void {
  watch(
    [target, options],
    ([list], _previous, onCleanup) => {
      if (list === null || typeof ResizeObserver === 'undefined') return
      let frame = 0
      const later = () => {
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => cut(list))
      }
      const observer = new ResizeObserver(later)
      observer.observe(list)
      window.addEventListener('resize', later, { passive: true })
      cut(list)
      onCleanup(() => {
        cancelAnimationFrame(frame)
        observer.disconnect()
        window.removeEventListener('resize', later)
      })
    },
    { flush: 'post', immediate: true },
  )
}
