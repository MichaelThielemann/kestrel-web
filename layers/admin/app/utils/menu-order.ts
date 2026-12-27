/** The entries of a menu with those in the danger colour last, in their own order, behind one rule. */
export function dangerLast<T extends { danger?: boolean; separatorBefore?: boolean }>(items: T[]): T[] {
  const danger = items.filter((item) => item.danger)
  if (!danger.length) return items
  const safe = items
    .filter((item) => !item.danger)
    .map((item, index) => (index === 0 ? { ...item, separatorBefore: false } : item))
  return [...safe, ...danger.map((item, index) => ({ ...item, separatorBefore: index === 0 && safe.length > 0 }))]
}

/** The entries of a menu where a hint that several share stands under the first of them only. */
export function hintsOnce<T extends { hint?: string }>(items: T[]): T[] {
  const said = new Set<string>()
  return items.map((item) => {
    if (item.hint === undefined || !said.has(item.hint)) {
      if (item.hint !== undefined) said.add(item.hint)
      return item
    }
    return { ...item, hint: undefined }
  })
}
