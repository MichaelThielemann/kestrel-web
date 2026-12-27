const TAKES_ESCAPE =
  'input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable]:not([contenteditable="false"])'

/** Whether a key press inside a list view clears its selection: Escape, unless a field takes it or something else has handled it. */
export function clearsSelection(event: KeyboardEvent): boolean {
  return (
    event.key === 'Escape' &&
    !event.defaultPrevented &&
    !(event.target instanceof Element && event.target.matches(TAKES_ESCAPE))
  )
}
