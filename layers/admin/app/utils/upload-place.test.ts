import { describe, expect, it } from 'vitest'
import type { BlockRow } from './block-tree'
import type { RowMemory } from './row-memory'
import { uploadPlace } from './upload-place'

const block = (id: string, props: Record<string, unknown>, slots?: Record<string, unknown>): BlockRow => ({
  id,
  type: 'hero',
  props,
  ...(slots ? { slots } : {}),
})
const memory = (path: string, rows: Record<string, unknown>[], keys: number[] = rows.map((_, i) => i)) =>
  new Map<string, RowMemory>([[path, { rows, keys, next: Math.max(-1, ...keys) + 1, open: [] }]])
const place = (values: Record<string, unknown>, address: string, known: Map<string, RowMemory> = new Map()) =>
  uploadPlace({ values, blocksField: 'body', address, memory: known, propsOf: (b) => b.props })

describe('the place of an upload', () => {
  it('is a field of the record', () => {
    const found = place({ cover: 'a' }, '/cover')!
    expect(found.value).toBe('a')
    expect(found.root).toBe('cover')
    expect(found.replaced('n')).toBe('n')
    expect(found.step).toBe('cover')
  })

  it('is a prop of the block with that id wherever it was moved to, inside another block too', () => {
    const values = { body: [block('b2', { image: null }, { main: [block('b1', { image: null })] })] }
    const found = place(values, 'blocks:b1/image')!
    expect(found.root).toBe('body')
    expect(found.step).toBe('content:prop:b1:image')
    expect(found.replaced('n')).toEqual([block('b2', { image: null }, { main: [block('b1', { image: 'n' })] })])
  })

  it('is gone with its block', () => {
    expect(place({ body: [block('b2', {})] }, 'blocks:b1/image')).toBeNull()
  })

  it('is the row of a list, followed where the row moved', () => {
    const rows = [
      { note: 'one', pic: null },
      { note: 'two', pic: null },
    ]
    const known = memory('items/items', rows, [3, 4])
    const found = place({ items: [rows[1], rows[0]] }, 'items/items#4/pic', known)!
    expect(found.replaced('n')).toEqual([
      { note: 'two', pic: 'n' },
      { note: 'one', pic: null },
    ])
    found.remember('n')
    expect(known.get('items/items')).toMatchObject({
      rows: [
        { note: 'two', pic: 'n' },
        { note: 'one', pic: null },
      ],
      keys: [4, 3],
    })
  })

  it('is the row of a list in a block, and never a row at its place that differs from it', () => {
    const rows = [{ note: 'one' }, { note: 'two' }]
    const known = memory('blocks:b1/items', rows)
    const values = { body: [block('b1', { items: [{ note: 'one' }, { note: 'changed' }] })] }
    expect(place(values, 'blocks:b1/items#1/pic', known)).toBeNull()
  })

  it('is the one of two equal rows while the list is as it was', () => {
    const rows = [{ pic: null }, { pic: null }]
    expect(place({ items: rows }, 'items/items#1/pic', memory('items/items', rows))!.replaced('n')).toEqual([
      { pic: null },
      { pic: 'n' },
    ])
  })

  it('is gone with its row, and never a row that is only equal or stands where it stood', () => {
    const rows = [{ note: 'one' }, { note: 'two' }, { note: 'three' }]
    const known = memory('items/items', rows)
    expect(place({ items: [{ note: 'one' }, { note: 'three' }] }, 'items/items#1/pic', known)).toBeNull()
    const twins = [{ note: 'same' }, { note: 'same' }]
    expect(place({ items: [{ note: 'same' }] }, 'items/items#1/pic', memory('items/items', twins))).toBeNull()
  })

  it('is found through a list inside a row', () => {
    const inner = [{ pic: null }]
    const outer = [{ sub: inner }]
    const known = new Map([...memory('items/items', outer), ...memory('items/items#0/sub', inner)])
    expect(place({ items: outer }, 'items/items#0/sub#0/pic', known)!.replaced('n')).toEqual([{ sub: [{ pic: 'n' }] }])
  })
})
