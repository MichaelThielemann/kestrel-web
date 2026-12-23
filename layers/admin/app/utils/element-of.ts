/** The element a component rendered, or `null` while it renders none. */
export function elementOf(component: { $el: unknown } | null | undefined): HTMLElement | null {
  return component?.$el instanceof HTMLElement ? component.$el : null
}
