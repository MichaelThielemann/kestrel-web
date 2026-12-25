import { nextTick, ref } from 'vue'

/**
 * Leads from a link to a row of the tables in `root` and back: `show` scrolls the row with the key into view, marks it until
 * another one is shown, and puts the focus on it; `back` takes the mark away and puts the focus on the link again, or on
 * `root` when the link is gone.
 */
export function useLiveRows(root: () => HTMLElement | null) {
  const marked = ref<string | null>(null)
  let origin: Element | null = null

  async function show(key: string) {
    origin = document.activeElement
    marked.value = key
    await nextTick()
    goTo(root()?.querySelector('.ui-table__row--marked'))
  }

  function back() {
    const top = root()
    const linked = origin !== null && origin.isConnected && top?.contains(origin) === true
    goTo(linked ? origin : top)
    if (!linked) top?.scrollTo?.({ top: 0 })
    origin = null
    marked.value = null
  }

  return { marked, show, back }
}

function goTo(target: Element | null | undefined) {
  if (!(target instanceof HTMLElement)) return
  if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'center' })
  target.focus({ preventScroll: true })
}

/** The attributes of a row with `key`, whose marked state is that of `useLiveRows`. */
export function liveRowAttrs(key: string, marked: string | null): Record<string, unknown> {
  return key === marked ? { class: 'ui-table__row--marked', tabindex: -1, 'aria-current': 'true' } : {}
}
