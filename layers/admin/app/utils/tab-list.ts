/** A tab of `KestrelUiTabList`: its id, which also names its panel, the label it shows without a `tab` slot, and an optional mark. */
export interface TabListItem {
  id: string
  label: string
  /** Marks the tab with an icon; the text is read as part of its name. */
  mark?: string
  /** Shows the mark as an error instead of a warning. */
  markTone?: 'danger'
}

/** The accessible name of the button of the overflow menu: the selected tab while the menu holds it, and apart from it the marked tabs the menu holds. */
export function overflowName(more: string, selected: TabListItem | undefined, marked: readonly TabListItem[]): string {
  const head = selected === undefined ? more : [`${more}: ${selected.label}`, selected.mark].filter(Boolean).join(', ')
  if (marked.length === 0) return head
  const hint = `${more}, ${marked[0]!.mark ?? ''}: ${marked.map((tab) => tab.label).join(', ')}`
  return selected === undefined ? hint : `${head}. ${hint}`
}
