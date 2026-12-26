/** A tab of `KestrelUiTabList`: its id, which also names its panel, the label it shows without a `tab` slot, and an optional mark. */
export interface TabListItem {
  id: string
  label: string
  /** Marks the tab with an icon; the text is read as part of its name. */
  mark?: string
  /** Shows the mark as an error instead of a warning. */
  markTone?: 'danger'
}

/**
 * The accessible name of the button of the overflow menu. It holds what the button shows, one after the other: the selected
 * tab while the menu holds it, and how many tabs of the menu are marked, which it then lists.
 */
export function overflowName(more: string, selected: TabListItem | undefined, marked: readonly TabListItem[]): string {
  const shown = selected === undefined ? more : `${more}: ${selected.label}`
  const first = marked[0]
  if (first === undefined) return selected?.mark === undefined ? shown : `${shown}, ${selected.mark}`
  const name = `${shown}, ${marked.length} (${first.mark ?? ''}): ${marked.map((tab) => tab.label).join(', ')}`
  return selected?.mark === undefined ? name : `${name}. ${selected.label}: ${selected.mark}`
}
