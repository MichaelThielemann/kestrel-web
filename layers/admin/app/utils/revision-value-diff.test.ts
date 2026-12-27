import { describe, expect, it } from 'vitest'
import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { blockPropDiffs, diffValue, type ValueDiff } from './revision-value-diff'

const field = (type: string, options?: Record<string, unknown>): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...(options ? { options } : {}),
})
const text = field('text')
const richtext = field('richtext')
const repeater = field('repeater', { fields: { title: text, body: richtext, link: field('text') } })
const nested = field('repeater', { fields: { name: text, items: repeater } })

function rowsOf(diff: ValueDiff | null) {
  if (diff?.kind !== 'rows') throw new Error('expected rows')
  return diff.rows
}

describe('diffValue', () => {
  it('returns null for equal values, empty values counting as equal', () => {
    expect(diffValue(text, 'a', 'a')).toBeNull()
    expect(diffValue(text, '', undefined)).toBeNull()
    expect(diffValue(repeater, [], null)).toBeNull()
  })

  it('compares text and slug fields word by word', () => {
    const diff = diffValue(text, 'old title', 'new title')
    expect(diff).toMatchObject({ kind: 'words' })
    expect(diff?.kind === 'words' && diff.ops.map((op) => op.kind)).toEqual(['removed', 'added', 'same'])
  })

  it('compares richtext by its plain text and reports a change of formatting alone', () => {
    const diff = diffValue(richtext, '<p>Hello <em>world</em></p>', '<p>Hello <strong>world</strong></p>')
    expect(diff).toMatchObject({ kind: 'words', formattingOnly: true })
    const changed = diffValue(richtext, '<p>Hello world</p>', '<p>Hello there</p>')
    expect(changed).toMatchObject({ kind: 'words', formattingOnly: false })
  })

  it('compares other fields as a whole value', () => {
    expect(diffValue(field('number'), 1, 2)).toEqual({ kind: 'value', before: 1, after: 2 })
    expect(diffValue(field('boolean'), true, false)).toEqual({ kind: 'value', before: true, after: false })
    expect(diffValue(field('choice', { multiple: true }), ['a'], ['a', 'b'])).toMatchObject({ kind: 'value' })
  })

  it('treats a string of an unknown field as text', () => {
    expect(diffValue(undefined, 'a b', 'a c')).toMatchObject({ kind: 'words' })
  })
})

describe('diffValue on a repeater without sub-fields', () => {
  it('compares the rows as a whole value', () => {
    const bare = field('repeater')
    expect(diffValue(bare, [{ a: 1 }], [{ a: 2 }])).toEqual({ kind: 'value', before: [{ a: 1 }], after: [{ a: 2 }] })
    expect(diffValue(bare, [{ a: 1 }], [{ a: 1 }])).toBeNull()
  })
})

describe('diffValue on repeaters', () => {
  const row = (title: string, body = '<p>x</p>') => ({ title, body })

  it('lists only the rows that differ, with the fields that differ in them', () => {
    const rows = rowsOf(
      diffValue(repeater, [row('One'), row('Two'), row('Three')], [row('One'), row('Two changed'), row('Three')]),
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ status: 'changed', position: 2 })
    expect(rows[0]?.fields.map((entry) => entry.name)).toEqual(['title'])
    expect(rows[0]?.fields[0]?.diff).toMatchObject({ kind: 'words' })
  })

  it('reports added and removed rows with the fields they hold', () => {
    const added = rowsOf(diffValue(repeater, [row('One')], [row('One'), row('Two')]))
    expect(added).toMatchObject([{ status: 'added', position: 2 }])
    expect(added[0]?.fields.map((entry) => entry.name).sort()).toEqual(['body', 'title'])
    const removed = rowsOf(diffValue(repeater, [row('One'), row('Two')], [row('Two')]))
    expect(removed).toMatchObject([{ status: 'removed', position: 1 }])
  })

  it('does not report the rows after an inserted row as changed', () => {
    const rows = rowsOf(diffValue(repeater, [row('A'), row('B'), row('C')], [row('A'), row('New'), row('B'), row('C')]))
    expect(rows).toMatchObject([{ status: 'added', position: 2 }])
  })

  it('pairs a replaced row with the row it replaces and compares them field by field', () => {
    const rows = rowsOf(diffValue(repeater, [row('A'), row('B', '<p>one</p>')], [row('A'), row('B', '<p>two</p>')]))
    expect(rows).toHaveLength(1)
    expect(rows[0]?.fields.map((entry) => entry.name)).toEqual(['body'])
  })

  it('compares repeaters nested in repeaters recursively', () => {
    const before = [{ name: 'Group', items: [row('A'), row('B')] }]
    const after = [{ name: 'Group', items: [row('A'), row('B edited')] }]
    const outer = rowsOf(diffValue(nested, before, after))
    expect(outer).toMatchObject([{ status: 'changed', position: 1 }])
    expect(outer[0]?.fields.map((entry) => entry.name)).toEqual(['items'])
    const inner = rowsOf(outer[0]?.fields[0]?.diff ?? null)
    expect(inner).toMatchObject([{ status: 'changed', position: 2 }])
    expect(inner[0]?.fields[0]).toMatchObject({ name: 'title', diff: { kind: 'words' } })
  })

  it('reports a reordered row as the rows that left the common order', () => {
    const rows = rowsOf(diffValue(repeater, [row('A'), row('B'), row('C')], [row('C'), row('A'), row('B')]))
    expect(rows.map((entry) => entry.status)).toEqual(['added', 'removed'])
    expect(rows.map((entry) => entry.position)).toEqual([1, 3])
  })

  it('counts the unchanged rows', () => {
    const diff = diffValue(repeater, [row('A'), row('B')], [row('A'), row('B 2')])
    expect(diff).toMatchObject({ kind: 'rows', unchanged: 1, total: 2 })
  })

  it('ignores a row of a field the definition does not know', () => {
    expect(diffValue(repeater, [{ title: 'A', stray: 'x' }], [{ title: 'A', stray: 'y' }])).toBeNull()
  })
})

describe('blockPropDiffs', () => {
  const definitions = { text: { body: richtext, heading: text }, gallery: { slides: repeater } }
  const block = (
    id: string,
    type: string,
    props: Record<string, unknown>,
    slots?: Record<string, BlockNode[]>,
  ): BlockNode => ({ id, type, props, ...(slots ? { slots } : {}) })

  it('compares the props of blocks that exist in both trees by id', () => {
    const before = [block('a', 'text', { heading: 'Old head', body: '<p>same</p>' })]
    const after = [block('a', 'text', { heading: 'New head', body: '<p>same</p>' })]
    const result = blockPropDiffs(before, after, definitions)
    expect(Object.keys(result)).toEqual(['a'])
    expect(result.a?.map((entry) => entry.name)).toEqual(['heading'])
    expect(result.a?.[0]?.diff).toMatchObject({ kind: 'words' })
  })

  it('reaches blocks inside slots and repeaters inside props', () => {
    const slide = (title: string) => ({ title, body: '<p>x</p>' })
    const before = [block('s', 'text', {}, { default: [block('g', 'gallery', { slides: [slide('One')] })] })]
    const after = [
      block('s', 'text', {}, { default: [block('g', 'gallery', { slides: [slide('One'), slide('Two')] })] }),
    ]
    const result = blockPropDiffs(before, after, definitions)
    expect(Object.keys(result)).toEqual(['g'])
    expect(result.g?.[0]?.diff).toMatchObject({ kind: 'rows' })
  })

  it('skips blocks that moved without a prop change, that exist in one tree only, or that changed type', () => {
    const before = [
      block('a', 'text', { heading: 'x' }),
      block('b', 'text', { heading: 'y' }),
      block('c', 'text', { heading: 'z' }),
    ]
    const after = [
      block('b', 'text', { heading: 'y' }),
      block('a', 'gallery', { slides: [] }),
      block('d', 'text', { heading: 'z' }),
    ]
    expect(blockPropDiffs(before, after, definitions)).toEqual({})
  })

  it('ignores the props of a type that is defined without fields and compares those of an undefined type', () => {
    const changed = (type: string) =>
      blockPropDiffs([block('a', type, { x: 'old' })], [block('a', type, { x: 'new' })], { plain: {} })
    expect(changed('plain')).toEqual({})
    expect(Object.keys(changed('gone'))).toEqual(['a'])
  })

  it('returns nothing when a block has no id', () => {
    expect(
      blockPropDiffs(
        [{ id: '', type: 'text', props: { heading: 'a' } }],
        [{ id: '', type: 'text', props: { heading: 'b' } }],
        definitions,
      ),
    ).toEqual({})
  })

  it('marks the side that does not store a prop with a default, and never names the default itself', () => {
    const withDefaults = {
      notice: { heading: { ...text, default: 'News' }, dated: { ...field('boolean'), default: true } },
    }
    const child = (props: Record<string, unknown>) => [
      block('s', 'text', {}, { default: [block('n', 'notice', props)] }),
    ]
    expect(blockPropDiffs(child({}), child({ heading: '', dated: null }), withDefaults)).toEqual({
      n: [
        { name: 'heading', diff: { kind: 'value', before: undefined, after: '', notStored: 'before' } },
        { name: 'dated', diff: { kind: 'value', before: undefined, after: null, notStored: 'before' } },
      ],
    })
    expect(blockPropDiffs(child({ dated: false }), child({}), withDefaults)).toEqual({
      n: [{ name: 'dated', diff: { kind: 'value', before: false, after: undefined, notStored: 'after' } }],
    })
    expect(blockPropDiffs(child({ heading: 'News' }), child({ heading: '' }), withDefaults).n?.[0]?.diff).toMatchObject(
      { kind: 'words' },
    )
    expect(blockPropDiffs(child({}), child({}), withDefaults)).toEqual({})
  })

  describe('of a prop with a default that one side does not store', () => {
    const lines = field('repeater', { fields: { title: text } })
    const withDefaults = {
      notice: {
        heading: { ...text, default: 'News' },
        body: { ...richtext, default: '<p>News</p>' },
        lines: { ...lines, default: [{ title: 'News' }] },
      },
    }
    const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ')
    const diffOf = (before: Record<string, unknown>, after: Record<string, unknown>) =>
      blockPropDiffs([block('n', 'notice', before)], [block('n', 'notice', after)], withDefaults).n?.[0]?.diff

    it.each([
      ['heading', long],
      ['body', `<p>${long}</p>`],
    ])('keeps the whole text of %s', (name, value) => {
      expect(diffOf({ [name]: value }, {})).toEqual({
        kind: 'words',
        ops: [{ kind: 'removed', text: long }],
        formattingOnly: false,
        notStored: 'after',
      })
      expect(diffOf({}, { [name]: value })).toEqual({
        kind: 'words',
        ops: [{ kind: 'added', text: long }],
        formattingOnly: false,
        notStored: 'before',
      })
    })

    it('keeps every row of a repeater', () => {
      const rows = [{ title: 'One' }, { title: 'Two' }]
      const removed = diffOf({ lines: rows }, {})
      expect(removed).toMatchObject({ kind: 'rows', notStored: 'after' })
      expect(rowsOf(removed ?? null).map((row) => [row.status, row.position])).toEqual([
        ['removed', 1],
        ['removed', 2],
      ])
      const added = diffOf({}, { lines: rows })
      expect(added).toMatchObject({ kind: 'rows', notStored: 'before' })
      expect(rowsOf(added ?? null).map((row) => [row.status, row.position])).toEqual([
        ['added', 1],
        ['added', 2],
      ])
    })

    it('shows both sides where there is no text and no row to show', () => {
      expect(diffOf({}, { lines: [] })).toEqual({ kind: 'value', before: undefined, after: [], notStored: 'before' })
      expect(diffOf({ body: '<p></p>' }, {})).toEqual({
        kind: 'value',
        before: '<p></p>',
        after: undefined,
        notStored: 'after',
      })
    })
  })
})
