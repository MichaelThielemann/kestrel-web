/** Whether the focus moves on to something inside the element that listens to `focusout`. */
export function focusStays(event: FocusEvent): boolean {
  const next = event.relatedTarget
  return next instanceof Node && event.currentTarget instanceof Node && event.currentTarget.contains(next)
}
