import { nextTick, ref } from 'vue'

/** Leads to a row of the tables in `root` by its key: scrolls it into view, marks it until another one is shown, and puts the focus on it. */
export function useLiveRows(root: () => HTMLElement | null) {
  const marked = ref<string | null>(null)

  async function show(key: string) {
    marked.value = key
    await nextTick()
    const row = root()?.querySelector<HTMLElement>('.ui-table__row--marked')
    if (!row) return
    if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'center' })
    row.focus({ preventScroll: true })
  }

  return { marked, show }
}

/** The attributes of a row with `key`, whose marked state is that of `useLiveRows`. */
export function liveRowAttrs(key: string, marked: string | null): Record<string, unknown> {
  return key === marked ? { class: 'ui-table__row--marked', tabindex: -1, 'aria-current': 'true' } : {}
}
