/** Remembers where removed rows stood, so that any of them, put back in any order, lands in its old place. */
export function createRemovedRows() {
  const behind = new Map<number, number | null>()

  function lastBehind(key: number | null): number | null {
    for (const [removed, before] of behind) if (before === key) return lastBehind(removed)
    return key
  }

  return {
    /** Call with the keys as they are before the row at `at` leaves them. */
    remove(keys: readonly number[], at: number): void {
      behind.set(keys[at]!, lastBehind(at > 0 ? keys[at - 1]! : null))
    },
    /** The index in `keys` at which the removed `key` goes back. */
    restore(keys: readonly number[], key: number): number {
      let before = behind.get(key) ?? null
      while (before !== null && !keys.includes(before)) before = behind.get(before) ?? null
      behind.delete(key)
      return before === null ? 0 : keys.indexOf(before) + 1
    },
    clear(): void {
      behind.clear()
    },
  }
}
