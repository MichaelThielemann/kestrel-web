import { onMounted, onUnmounted, ref, type Ref } from 'vue'
import { hiddenFromRow } from '../utils/row-fit'
import type { TabListItem } from '../utils/tab-list'

/** The mark a scroll arrow shows for the marked tabs out of view on its side. */
export interface CueMark {
  tone: 'warning' | 'danger'
  text: string
}

interface TabStrip {
  frame: Ref<HTMLElement | null>
  list: Ref<HTMLElement | null>
  tabs: () => readonly TabListItem[]
  menu: () => boolean
  row: () => boolean
}

function markWidth(item: HTMLElement): number {
  const mark = item.querySelector<HTMLElement>('.ui-tabs__mark')
  if (!mark) return 0
  return mark.offsetWidth + (Number.parseFloat(getComputedStyle(item).columnGap) || 0)
}

function hiddenForMenu(row: HTMLElement, el: HTMLElement, boxes: { id: string; right: number }[]): string[] {
  const trigger = row.querySelector<HTMLElement>('.ui-tabs__more')
  const face = trigger?.querySelector<HTMLElement>('.ui-tabs__more-face')
  const reserve = trigger?.querySelector<HTMLElement>('.ui-tabs__more-reserve')
  if (!trigger || !face || !reserve) return hiddenFromRow(boxes, row.clientWidth, 0)
  const margin = Number.parseFloat(getComputedStyle(trigger).marginInlineStart) || 0
  const chrome = margin + trigger.offsetWidth - face.offsetWidth
  const icon = Number.parseFloat(getComputedStyle(reserve).paddingInlineEnd) || 0
  const nameWidths = new Map(
    Array.from(el.querySelectorAll<HTMLElement>('[role="tab"]'), (item) => [
      item.dataset.tab ?? '',
      (item.querySelector<HTMLElement>('.ui-tabs__label')?.offsetWidth ?? 0) + markWidth(item),
    ]),
  )
  let content = Math.max(reserve.offsetWidth, reserve.scrollWidth)
  let next = hiddenFromRow(boxes, row.clientWidth, chrome + content)
  for (;;) {
    const widest = Math.max(content, ...next.map((id) => (nameWidths.get(id) ?? 0) + icon))
    if (widest <= content) return next
    content = widest
    next = hiddenFromRow(boxes, row.clientWidth, chrome + content)
  }
}

/**
 * What a `TabList` measures in its row: the tabs that move into the menu and where its button stands, or, without a
 * menu, on which side the row goes on and which marks are out of view there. `updateFade` follows the scroll position
 * from mount to unmount; the caller calls it and `fit` again when the row or the tabs change.
 */
export function useTabStripLayout({ frame, list, tabs, menu, row }: TabStrip) {
  const hidden = ref<readonly string[]>([])
  const moreOffset = ref(0)
  const fadeStart = ref(false)
  const fadeEnd = ref(false)
  const cueMarks = ref<{ start?: CueMark; end?: CueMark }>({})

  function marksOutOfView(el: HTMLElement): { start?: CueMark; end?: CueMark } {
    const found: { start?: CueMark; end?: CueMark } = {}
    const items = el.querySelectorAll<HTMLElement>('.ui-tabs__mark')
    if (items.length === 0) return found
    const style = getComputedStyle(el)
    const rtl = style.direction === 'rtl'
    const view = el.getBoundingClientRect()
    const cue = (Number.parseFloat(style.scrollPaddingLeft) || 0) / 2
    for (const item of items) {
      const box = item.getBoundingClientRect()
      const before = rtl ? box.right > view.right - cue : box.left < view.left + cue
      const after = rtl ? box.left < view.left + cue : box.right > view.right - cue
      const side = fadeStart.value && before ? 'start' : fadeEnd.value && after ? 'end' : undefined
      if (side === undefined || found[side]?.tone === 'danger') continue
      const id = item.closest<HTMLElement>('[data-tab]')?.dataset.tab
      const tab = tabs().find((entry) => entry.id === id)
      if (tab?.mark !== undefined) found[side] = { tone: tab.markTone ?? 'warning', text: tab.mark }
    }
    return found
  }

  function updateFade() {
    const el = list.value
    if (!el || !row() || menu()) {
      fadeStart.value = false
      fadeEnd.value = false
      cueMarks.value = {}
      return
    }
    const offset = Math.abs(el.scrollLeft)
    fadeStart.value = offset > 1
    fadeEnd.value = offset + el.clientWidth < el.scrollWidth - 1
    cueMarks.value = marksOutOfView(el)
  }

  function fit() {
    const around = frame.value
    const el = list.value
    if (!menu() || !around || !el) {
      if (hidden.value.length > 0) hidden.value = []
      return
    }
    const rtl = getComputedStyle(el).direction === 'rtl'
    const listBox = el.getBoundingClientRect()
    const extent = (item: HTMLElement) => {
      const box = item.getBoundingClientRect()
      return rtl ? listBox.right - box.left : box.right - listBox.left
    }
    const boxes = Array.from(el.querySelectorAll<HTMLElement>('[role="tab"]'), (item) => ({
      id: item.dataset.tab ?? '',
      right: extent(item),
    }))
    const next = hiddenForMenu(around, el, boxes)
    if (next.join('\n') !== hidden.value.join('\n')) hidden.value = next
    const shown = boxes.filter((box) => !next.includes(box.id))
    moreOffset.value = shown.length > 0 ? shown[shown.length - 1]!.right : 0
  }

  onMounted(() => {
    list.value?.addEventListener('scroll', updateFade, { passive: true })
  })
  onUnmounted(() => {
    list.value?.removeEventListener('scroll', updateFade)
  })

  return { hidden, moreOffset, fadeStart, fadeEnd, cueMarks, updateFade, fit }
}
