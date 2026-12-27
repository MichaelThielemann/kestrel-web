import { describe, expect, it, vi } from 'vitest'
import type { BlockRow } from './block-tree'
import { followBlockMarks } from './form-marks'

vi.mock('#kestrel/consumer-admin-i18n', () => ({ default: {} }))

const block = (props: Record<string, unknown>, more: Partial<BlockRow> = {}): BlockRow => ({
  id: 'b1',
  type: 'box',
  props,
  ...more,
})
const isGap = (message: string) => message === 'Required.'
const follow = (
  marks: { field?: string; message: string; path?: string[]; alias?: true }[],
  before: BlockRow[],
  after: BlockRow[],
) =>
  followBlockMarks(new Map([['b1', marks]]), before, after, isGap, (_id, list) =>
    list.filter(({ message }) => isGap(message) && !after[0]?.props?.title),
  ).get('b1')

describe('followBlockMarks', () => {
  const marks = [
    { field: 'title', message: 'Too short.' },
    { field: 'link', message: 'Gone.' },
  ]

  it('takes the mark of the corrected value and leaves the others', () => {
    expect(follow(marks, [block({ title: 'a', link: 'x' })], [block({ title: 'abc', link: 'x' })])).toEqual([marks[1]])
  })

  it('leaves all where another block changed, and where the block only moved', () => {
    const other = { ...block({}), id: 'b2' }
    expect(follow(marks, [block({ title: 'a' }), other], [other, block({ title: 'a' })])).toEqual(marks)
  })

  it('takes all with the block, also in a slot, and what is said about the block as a whole with any change of it', () => {
    const box = { ...block({}), id: 'b0', slots: { main: [block({ title: 'a' })] } }
    expect(follow(marks, [box], [{ ...box, slots: { main: [] } }])).toBeUndefined()
    expect(follow([{ message: 'Refused.' }], [block({ title: 'a' })], [block({ title: 'b' })])).toBeUndefined()
    expect(follow([{ message: 'Refused.', alias: true }], [block({ title: 'a' })], [block({ title: 'b' })])).toEqual([
      { message: 'Refused.', alias: true },
    ])
  })

  it('moves the mark of a row with its row, and takes that of a deleted or corrected one', () => {
    const rows = [
      { field: 'rows', message: 'Too long.', path: ['0', 'name'] },
      { field: 'rows', message: 'Too long.', path: ['2', 'name'] },
    ]
    const before = [block({ rows: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] })]
    expect(follow(rows, before, [block({ rows: [{ name: 'b' }, { name: 'c' }] })])).toEqual([
      { field: 'rows', message: 'Too long.', path: ['1', 'name'] },
    ])
    expect(follow(rows, before, [block({ rows: [{ name: 'a' }, { name: 'b' }, { name: 'd' }] })])).toEqual([rows[0]])
  })

  it('asks for a value only where one is still missing', () => {
    const empty = [{ field: 'title', message: 'Required.' }]
    expect(follow(empty, [block({ title: '' })], [block({ title: '', link: 'y' })])).toEqual(empty)
    expect(follow(empty, [block({ title: '' })], [block({ title: 'a' })])).toBeUndefined()
  })
})
