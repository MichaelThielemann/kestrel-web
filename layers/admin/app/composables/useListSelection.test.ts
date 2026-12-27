import { describe, expect, it } from 'vitest'
import { nextTick, ref } from 'vue'
import { useListSelection } from './useListSelection'

const row = (id: string, version = 1) => ({ id, version })
const versionOf = (entry: Record<string, unknown>) => entry.version

describe('useListSelection', () => {
  it('ticks and unticks the rows of the shown page and leaves those of other pages chosen', () => {
    const rows = ref([row('a'), row('b')])
    const { selected, allSelected, headerIndeterminate, toggleRow, toggleAll } = useListSelection(rows)
    toggleRow('a', true)
    expect([allSelected.value, headerIndeterminate.value]).toEqual([false, true])

    rows.value = [row('c'), row('d')]
    expect([allSelected.value, headerIndeterminate.value]).toEqual([false, false])
    toggleAll(true)
    expect([...selected]).toEqual(['a', 'c', 'd'])
    expect(allSelected.value).toBe(true)
    toggleAll(false)
    expect([...selected]).toEqual(['a'])
  })

  it('keeps of a chosen entry what its row last said, also once another page shows, and forgets it with the choice', async () => {
    const rows = ref([row('a'), row('b')])
    const { entryOf, elsewhere, toggleRow } = useListSelection(rows, versionOf)
    toggleRow('a', true)
    rows.value = [row('c')]
    await nextTick()
    expect([entryOf('a'), entryOf('b'), entryOf('c')]).toEqual([1, undefined, 1])
    expect(elsewhere.value).toBe(1)

    rows.value = [row('a', 2)]
    await nextTick()
    expect(entryOf('a')).toBe(2)
    expect(elsewhere.value).toBe(0)
    rows.value = [row('c')]
    await nextTick()
    expect(entryOf('a')).toBe(2)
    toggleRow('a', false)
    expect(entryOf('a')).toBeUndefined()
  })

  it('takes a whole list at once, with the shown row before what was read', () => {
    const rows = ref([row('a', 1), row('b', 1)])
    const { selected, entryOf, elsewhere, choose, clear } = useListSelection(rows, versionOf)
    choose(
      new Map([
        ['a', 5],
        ['c', 5],
      ]),
    )
    expect([...selected]).toEqual(['a', 'c'])
    expect([entryOf('a'), entryOf('c'), elsewhere.value]).toEqual([1, 5, 1])
    clear()
    expect([selected.size, entryOf('c')]).toEqual([0, undefined])
  })

  it('holds a thousand entries without a wait', () => {
    const rows = ref(Array.from({ length: 1000 }, (_, n) => row(`e${n}`)))
    const { selected, toggleAll, toggleRow } = useListSelection(rows, versionOf)
    toggleAll(true)
    for (let n = 0; n < 1000; n += 2) toggleRow(`e${n}`, false)
    expect(selected.size).toBe(500)
    toggleAll(false)
    expect(selected.size).toBe(0)
  })
})
