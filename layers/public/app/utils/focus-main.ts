/** Moves keyboard and screen-reader focus to the main landmark without scrolling, so a navigation reads the new content from its start. Does nothing when the layout has no `#site-main`. */
export function focusMain(): void {
  document.getElementById('site-main')?.focus({ preventScroll: true })
}
