const TABBABLE = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]'

function isTabbable(el: HTMLElement): boolean {
  if (el.tabIndex < 0 || el.hasAttribute('disabled') || el.closest('[inert], [hidden]')) return false
  if (el instanceof HTMLInputElement && el.type === 'hidden') return false
  const style = el.ownerDocument.defaultView?.getComputedStyle(el)
  return style?.display !== 'none' && style?.visibility !== 'hidden'
}

/** The control that Tab (or Shift+Tab) reaches from `from` in document order, or `null` at either end of the page. */
export function nextTabbable(from: HTMLElement, backwards = false): HTMLElement | null {
  const root = from.ownerDocument
  const all = [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => el === from || isTabbable(el))
  const at = all.indexOf(from)
  if (at === -1) return null
  return all[backwards ? at - 1 : at + 1] ?? null
}
