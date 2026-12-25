/** The entries of a menu with those in the danger colour last, in their own order, behind one rule. */
export function dangerLast<T extends { danger?: boolean; separatorBefore?: boolean }>(items: T[]): T[] {
  const danger = items.filter((item) => item.danger)
  if (!danger.length) return items
  const safe = items.filter((item) => !item.danger).map((item, index) => (index === 0 ? { ...item, separatorBefore: false } : item))
  return [...safe, ...danger.map((item, index) => ({ ...item, separatorBefore: index === 0 && safe.length > 0 }))]
}
