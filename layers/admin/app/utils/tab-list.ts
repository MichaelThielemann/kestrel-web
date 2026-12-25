/** A tab of `KestrelUiTabList`: its id, which also names its panel, the label it shows without a `tab` slot, and an optional mark. */
export interface TabListItem {
  id: string
  label: string
  /** Marks the tab with an icon; the text is read as part of its name. */
  mark?: string
}
