import { reactive } from 'vue'
import { describe, expect, it } from 'vitest'
import { historySize, readSnapshot, takeSnapshot } from './history-snapshot'

const items = (n: number, changed?: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `b${i}`, props: { text: i === changed ? 'changed' : `text ${i}` } }))

describe('history snapshots', () => {
  it('reads back fresh values equal to the ones taken', () => {
    const values = reactive<Record<string, unknown>>({ title: 'Home', body: items(3), seo: { title: 'x' } })
    const read = readSnapshot(takeSnapshot(values, {}))

    expect(read).toEqual({ title: 'Home', body: items(3), seo: { title: 'x' } })
    expect(read.body).not.toBe(values.body)
  })

  it('leaves out a key whose value is undefined', () => {
    const snapshot = takeSnapshot({ title: 'Home', note: undefined }, {})
    expect(readSnapshot(snapshot)).toEqual({ title: 'Home' })
  })

  it('shares the text of unchanged array items with the previous snapshot and counts only the new text', () => {
    const first = takeSnapshot({ body: items(50) }, { body: 1 })
    const second = takeSnapshot({ body: items(50, 7) }, { body: 2 }, first)

    const before = first.values.body
    const after = second.values.body
    if (typeof before !== 'object' || typeof after !== 'object') throw new Error('expected the body kept item by item')
    expect(after[0]).toBe(before[0])
    expect(after[7]).not.toBe(before[7])
    expect(second.ownSize).toBe(JSON.stringify({ id: 'b7', props: { text: 'changed' } }).length)
    expect(second.fullSize).toBeGreaterThan(second.ownSize * 40)
  })

  it('keeps the text of a key whose version is unchanged without reading the value again', () => {
    const first = takeSnapshot({ title: 'Home' }, { title: 4 })
    const second = takeSnapshot({ title: 'Home' }, { title: 4 }, first)

    expect(second.values.title).toBe(first.values.title)
    expect(second.ownSize).toBe(0)
  })

  it('sizes a run of snapshots with shared text counted once', () => {
    const first = takeSnapshot({ body: items(50) }, { body: 1 })
    const second = takeSnapshot({ body: items(50, 3) }, { body: 2 }, first)

    expect(historySize([first, second])).toBe(first.fullSize + second.ownSize)
    expect(historySize([second])).toBe(second.fullSize)
  })
})
