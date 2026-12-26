/**
 * The keys of the rows `next` that replace `rows`: a row equal to an old one keeps its key wherever it moved, any
 * other takes the key of the old row at its place while that is free, else a new one. `changed` holds the keys of the
 * rows no old row equals, `added` those of them that are new; `inPlace` says that one row changed where it stands and
 * nothing else did.
 */
export function reconcileKeys(
  rows: readonly unknown[],
  keys: readonly number[],
  next: readonly unknown[],
  newKey: () => number,
): { keys: number[], added: number[], changed: number[], inPlace: boolean } {
  const before = rows.map((row) => JSON.stringify(row))
  const after = next.map((row) => JSON.stringify(row))
  const source: (number | undefined)[] = after.map((row, i) => (before[i] === row ? i : undefined))
  const used = new Set(source.filter((i) => i !== undefined))
  after.forEach((row, i) => {
    if (source[i] !== undefined) return
    const from = before.findIndex((old, j) => old === row && !used.has(j))
    if (from === -1) return
    source[i] = from
    used.add(from)
  })
  const inPlace = before.length === after.length && source.filter((from) => from === undefined).length === 1 && source.every((from, i) => from === undefined || from === i)
  const added: number[] = []
  const changed: number[] = []
  const out = source.map((from, i) => {
    if (from !== undefined) return keys[from]!
    if (i < keys.length && !used.has(i)) {
      used.add(i)
      changed.push(keys[i]!)
      return keys[i]!
    }
    const key = newKey()
    added.push(key)
    changed.push(key)
    return key
  })
  return { keys: out, added, changed, inPlace }
}
