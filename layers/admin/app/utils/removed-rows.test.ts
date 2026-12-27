import { describe, expect, it } from 'vitest'
import { createRemovedRows } from './removed-rows'

const ALL = [1, 2, 3, 4]

function permutations<T>(items: readonly T[], length: number): T[][] {
  if (length === 0) return [[]]
  return items.flatMap((item) =>
    permutations(
      items.filter((other) => other !== item),
      length - 1,
    ).map((rest) => [item, ...rest]),
  )
}

describe('createRemovedRows', () => {
  it('puts any removed rows back in their old order, however they were removed and in whatever order they return', () => {
    const wrong: string[] = []
    for (const gone of permutations(ALL, 4)) {
      for (const back of permutations(gone, 4)) {
        const removed = createRemovedRows()
        let keys = [...ALL]
        for (const key of gone) {
          removed.remove(keys, keys.indexOf(key))
          keys = keys.filter((other) => other !== key)
        }
        for (const key of back) keys.splice(removed.restore(keys, key), 0, key)
        if (keys.join() !== ALL.join()) wrong.push(`removed ${gone.join()} restored ${back.join()}: ${keys.join()}`)
      }
    }
    expect(wrong).toEqual([])
  })

  it('keeps the old order when a removal follows a restore', () => {
    const removed = createRemovedRows()
    removed.remove([1, 2, 3], 0)
    removed.remove([2, 3], 0)
    const keys = [3]
    keys.splice(removed.restore(keys, 1), 0, 1)
    removed.remove(keys, 0)
    keys.shift()
    keys.splice(removed.restore(keys, 2), 0, 2)
    keys.splice(removed.restore(keys, 1), 0, 1)
    expect(keys).toEqual([1, 2, 3])
  })
})
