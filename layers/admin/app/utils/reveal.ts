/** The event a collapsed container around a field listens for, to open itself. */
export const REVEAL_EVENT = 'kestrel-reveal'

/**
 * Opens every collapsed container around a field under `root` that is marked invalid, or that says itself that it holds
 * such a field, so that the field can be seen and take the focus once the next render has happened.
 */
export function revealInvalid(root: Element): void {
  for (const target of root.querySelectorAll('[aria-invalid="true"], [data-row-invalid]')) {
    target.dispatchEvent(new CustomEvent(REVEAL_EVENT, { bubbles: true }))
  }
}
