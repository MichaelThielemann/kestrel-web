import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { countRevisionBlocks, diffRevision } from './revision-diff'
import type { StraySchema } from './stray-values'

const FIELDS_BY_TYPE = { teaser: { title: {}, image: {} }, text: { body: {} } }

function bodyDiff(
  before: unknown[],
  after: unknown[],
  fieldsByType?: Record<string, Record<string, { default?: unknown }>>,
) {
  const schema =
    fieldsByType &&
    boundaryCast<StraySchema>(
      {
        fields: {},
        blocks: Object.entries(fieldsByType).map(([name, fields]) => ({ name, fields, slots: ['default', 'items'] })),
        fieldTypes: {},
      },
      'json',
    )
  return diffRevision({ body: before }, { body: after }, KEYS, 'body', schema)
}

const KEYS = ['title', 'slug', 'status', 'body']

describe('countRevisionBlocks', () => {
  it('counts nested blocks by type', () => {
    const blocks = [
      { id: '1', type: 'hero' },
      {
        id: '2',
        type: 'section',
        slots: {
          default: [
            { id: '3', type: 'text' },
            { id: '4', type: 'text' },
          ],
        },
      },
    ]
    expect(countRevisionBlocks(blocks)).toEqual({ total: 4, byType: { hero: 1, section: 1, text: 2 } })
  })
})

describe('diffRevision', () => {
  it('names the top-level fields that differ', () => {
    const diff = diffRevision(
      { title: 'Old', slug: 'a', status: 'draft' },
      { title: 'New', slug: 'a', status: 'draft', body: [] },
      KEYS,
      'body',
    )
    expect(diff.fields).toEqual(['title'])
    expect(diff.equal).toBe(false)
  })

  it('treats null, undefined and an empty string as the same absence', () => {
    const diff = diffRevision(
      { title: 'T', slug: null },
      { title: 'T', slug: '', status: undefined, body: [] },
      KEYS,
      'body',
    )
    expect(diff.fields).toEqual([])
    expect(diff.equal).toBe(true)
  })

  it('tells a field one side does not have from a changed one', () => {
    const later = diffRevision({ title: 'T' }, { title: 'T', status: 'draft' }, KEYS, 'body')
    expect(later).toMatchObject({ fields: [], notInVersion: ['status'], notInCurrent: [], equal: true })
    const earlier = diffRevision({ title: 'T', status: 'draft' }, { title: 'T' }, KEYS, 'body')
    expect(earlier).toMatchObject({ fields: [], notInVersion: [], notInCurrent: ['status'], equal: true })
    expect(diffRevision({ title: 'T', status: null }, { title: 'T', status: 'draft' }, KEYS, 'body')).toMatchObject({
      fields: ['status'],
      notInVersion: [],
    })
  })

  it('ignores key order inside an object field', () => {
    const diff = diffRevision({ title: { a: 1, b: 2 } }, { title: { b: 2, a: 1 } }, ['title'], 'body')
    expect(diff.fields).toEqual([])
  })

  it('reports the block count and the types whose count changed', () => {
    const snapshot = {
      body: [
        { id: '1', type: 'hero' },
        { id: '2', type: 'text' },
      ],
    }
    const current = {
      body: [
        { id: '1', type: 'hero' },
        { id: '3', type: 'gallery' },
        { id: '4', type: 'gallery' },
      ],
    }
    const diff = diffRevision(snapshot, current, KEYS, 'body')

    expect(diff.blocksBefore).toBe(2)
    expect(diff.blocksAfter).toBe(3)
    expect(diff.blocks).toEqual([
      { type: 'gallery', before: 0, after: 2 },
      { type: 'text', before: 1, after: 0 },
    ])
  })

  it('leaves the blocks field out of the field list', () => {
    const diff = diffRevision({ body: [{ id: '1', type: 'hero' }] }, { body: [] }, KEYS, 'body')
    expect(diff.fields).toEqual([])
    expect(diff.equal).toBe(false)
  })

  it('reads a revision without a snapshot as fully different from a filled editor', () => {
    const diff = diffRevision(null, { title: 'T', body: [{ id: '1', type: 'hero' }] }, KEYS, 'body')
    expect(diff.fields).toEqual(['title'])
    expect(diff.blocksAfter).toBe(1)
  })
})

describe('diffRevision block content', () => {
  it('reports changed props of blocks whose types did not change', () => {
    const diff = bodyDiff(
      [{ id: 'a', type: 'teaser', props: { title: 'Old' } }],
      [{ id: 'a', type: 'teaser', props: { title: 'New' } }],
    )
    expect(diff.equal).toBe(false)
    expect(diff.blockContentChanged).toBe(true)
    expect(diff.blocks).toEqual([])
    expect(diff.fields).toEqual([])
  })

  it('reports reordered blocks', () => {
    const a = { id: 'a', type: 'teaser', props: { title: 'A' } }
    const b = { id: 'b', type: 'teaser', props: { title: 'B' } }
    const diff = bodyDiff([a, b], [b, a])
    expect(diff.equal).toBe(false)
    expect(diff.blockContentChanged).toBe(true)
  })

  it('treats empty variants inside props as equal', () => {
    const diff = bodyDiff(
      [{ id: 'a', type: 'teaser', props: { title: '', image: null, tags: [] } }],
      [{ id: 'a', type: 'teaser', props: { title: undefined, image: '', tags: undefined } }],
    )
    expect(diff.equal).toBe(true)
    expect(diff.blockContentChanged).toBe(false)
  })

  it('treats props that are all empty like a missing props object', () => {
    const diff = bodyDiff([{ id: 'a', type: 'teaser', props: { title: '' }, slots: {} }], [{ id: 'a', type: 'teaser' }])
    expect(diff.equal).toBe(true)
  })

  it('treats empty slots like missing slots', () => {
    const diff = bodyDiff([{ id: 'a', type: 'section', slots: { default: [] } }], [{ id: 'a', type: 'section' }])
    expect(diff.equal).toBe(true)
  })

  it('ignores a prop the block definition does not know when definitions are given', () => {
    const diff = bodyDiff(
      [{ id: 'a', type: 'teaser', props: { title: 'T' } }],
      [{ id: 'a', type: 'teaser', props: { title: 'T', legacy: 'x' } }],
      FIELDS_BY_TYPE,
    )
    expect(diff.equal).toBe(true)
  })

  it('compares every prop when no definitions are given', () => {
    const diff = bodyDiff(
      [{ id: 'a', type: 'teaser', props: { title: 'T' } }],
      [{ id: 'a', type: 'teaser', props: { title: 'T', legacy: 'x' } }],
    )
    expect(diff.equal).toBe(false)
  })

  it('still detects a changed known prop next to an unknown one', () => {
    const diff = bodyDiff(
      [{ id: 'a', type: 'teaser', props: { title: 'Old', legacy: 'x' } }],
      [{ id: 'a', type: 'teaser', props: { title: 'New' } }],
      FIELDS_BY_TYPE,
    )
    expect(diff.equal).toBe(false)
  })

  it('detects a change inside a nested slot', () => {
    const diff = bodyDiff(
      [{ id: 's', type: 'section', slots: { default: [{ id: 'a', type: 'text', props: { body: 'Old' } }] } }],
      [{ id: 's', type: 'section', slots: { default: [{ id: 'a', type: 'text', props: { body: 'New' } }] } }],
    )
    expect(diff.equal).toBe(false)
  })

  it('is equal for identical trees', () => {
    const tree = [{ id: 'a', type: 'teaser', props: { title: 'T' } }]
    expect(bodyDiff(tree, structuredClone(tree)).equal).toBe(true)
  })
})

describe('diffRevision block list', () => {
  const text = (id: string, body = id) => ({ id, type: 'text', props: { body } })

  it('names an added block and moves no sibling for it', () => {
    const diff = bodyDiff([text('A'), text('B'), text('C')], [text('A'), text('X'), text('B'), text('C')])
    expect(diff.blockList).toEqual([{ id: 'X', type: 'text', position: 2, kinds: ['added'], props: [] }])
  })

  it('names a removed block by its place in the version and moves no sibling for it', () => {
    const diff = bodyDiff([text('A'), text('X'), text('B')], [text('A'), text('B')])
    expect(diff.blockList).toEqual([{ id: 'X', type: 'text', position: 2, kinds: ['removed'], props: [] }])
  })

  it('names the block that left its place in the order', () => {
    const diff = bodyDiff([text('A'), text('B'), text('C')], [text('B'), text('C'), text('A')])
    expect(diff.blockList).toEqual([{ id: 'A', type: 'text', position: 3, kinds: ['moved'], props: [] }])
  })

  it('names a block that moved into another slot', () => {
    const before = [{ id: 's', type: 'section', slots: { default: [text('A')] } }, text('B')]
    const after = [{ id: 's', type: 'section', slots: { default: [] } }, text('B'), text('A')]
    const diff = bodyDiff(before, after)
    expect(diff.blockList).toEqual([{ id: 'A', type: 'text', position: 3, kinds: ['moved'], props: [] }])
  })

  it('names the props that changed on a block, not its children', () => {
    const before = [{ id: 's', type: 'section', props: { title: 'S' }, slots: { default: [text('A', 'one')] } }]
    const after = [{ id: 's', type: 'section', props: { title: 'S' }, slots: { default: [text('A', 'two')] } }]
    const diff = bodyDiff(before, after)
    expect(diff.blockList).toEqual([{ id: 'A', type: 'text', position: 2, kinds: ['changed'], props: ['body'] }])
  })

  it('lists changed props sorted, including a prop that appeared or vanished', () => {
    const diff = bodyDiff(
      [{ id: 'a', type: 'teaser', props: { title: 'T', image: 'x' } }],
      [{ id: 'a', type: 'teaser', props: { title: 'U', link: 'l' } }],
    )
    expect(diff.blockList).toEqual([
      { id: 'a', type: 'teaser', position: 1, kinds: ['changed'], props: ['image', 'link', 'title'] },
    ])
  })

  it('gives a block that moved and changed one entry with both kinds', () => {
    const diff = bodyDiff([text('A'), text('B'), text('C')], [text('B'), text('C'), text('A', 'edited')])
    expect(diff.blockList).toEqual([
      { id: 'A', type: 'text', position: 3, kinds: ['moved', 'changed'], props: ['body'] },
    ])
  })

  it('orders the entries by place in the editor, removed blocks by place in the version', () => {
    const diff = bodyDiff(
      [text('A'), text('R'), text('B'), text('C')],
      [text('A', 'edited'), text('B'), text('N'), text('C', 'edited')],
    )
    expect(diff.blockList?.map((entry) => [entry.id, entry.position, entry.kinds])).toEqual([
      ['A', 1, ['changed']],
      ['R', 2, ['removed']],
      ['N', 3, ['added']],
      ['C', 4, ['changed']],
    ])
  })

  it('reads the same id with another type as removed plus added', () => {
    const diff = bodyDiff([{ id: 'a', type: 'text' }], [{ id: 'a', type: 'teaser' }])
    expect(diff.blockList).toEqual([
      { id: 'a', type: 'teaser', position: 1, kinds: ['added'], props: [] },
      { id: 'a', type: 'text', position: 1, kinds: ['removed'], props: [] },
    ])
  })

  it('does not call a block changed when it differs only in empty values or unknown props', () => {
    const diff = bodyDiff(
      [{ id: 'a', type: 'teaser', props: { title: 'T', image: '' } }],
      [{ id: 'a', type: 'teaser', props: { title: 'T', legacy: 'x' } }],
      FIELDS_BY_TYPE,
    )
    expect(diff.blockList).toEqual([])
    expect(diff.equal).toBe(true)
  })

  it('gives no list but still reports the change when an id is missing', () => {
    const diff = bodyDiff([{ type: 'text', props: { body: 'a' } }], [{ type: 'text', props: { body: 'b' } }])
    expect(diff.blockList).toBeNull()
    expect(diff.blockContentChanged).toBe(true)
    expect(diff.equal).toBe(false)
  })

  it('gives no list but still reports the change when an id occurs twice', () => {
    const diff = bodyDiff([text('A'), text('A', 'x')], [text('A'), text('A', 'y')])
    expect(diff.blockList).toBeNull()
    expect(diff.blockContentChanged).toBe(true)
  })

  it('has an empty list and no change for identical trees', () => {
    const diff = bodyDiff([text('A')], [text('A')])
    expect(diff.blockList).toEqual([])
    expect(diff.blockContentChanged).toBe(false)
  })
})

describe('diffRevision fields the record never had', () => {
  const keys = ['title', 'accent']

  it('does not list a field the version leaves empty while the editor shows its placeholder value', () => {
    const diff = diffRevision({ title: 'T', accent: null }, { title: 'T', accent: '#2266cc' }, keys, '', undefined, {
      accent: '#2266cc',
    })
    expect(diff.fields).toEqual([])
    expect(diff.equal).toBe(true)
  })

  it('lists it once the editor holds another value', () => {
    expect(
      diffRevision({ title: 'T', accent: null }, { title: 'T', accent: '#aa0000' }, keys, '', undefined, {
        accent: '#2266cc',
      }).fields,
    ).toEqual(['accent'])
  })

  it('lists it without the placeholder values', () => {
    expect(diffRevision({ title: 'T', accent: null }, { title: 'T', accent: '#2266cc' }, keys, '').fields).toEqual([
      'accent',
    ])
  })
})

describe('diffRevision hidden blocks', () => {
  const text = (id: string, extra: Record<string, unknown> = {}) => ({
    id,
    type: 'text',
    props: { body: id },
    ...extra,
  })

  it('names a block hidden or shown in the editor', () => {
    const diff = bodyDiff([text('A'), text('B', { hidden: true })], [text('A', { hidden: true }), text('B')])
    expect(diff.equal).toBe(false)
    expect(diff.blockList).toEqual([
      { id: 'A', type: 'text', position: 1, kinds: ['hidden'], props: [] },
      { id: 'B', type: 'text', position: 2, kinds: ['shown'], props: [] },
    ])
  })

  it('names a block that changed and was hidden with both kinds', () => {
    const diff = bodyDiff([text('A')], [{ id: 'A', type: 'text', props: { body: 'new' }, hidden: true }])
    expect(diff.blockList).toEqual([
      { id: 'A', type: 'text', position: 1, kinds: ['changed', 'hidden'], props: ['body'] },
    ])
  })
})

describe('diffRevision and the default of a block prop', () => {
  const FIELDS = { notice: { heading: { default: 'News' }, note: {} }, section: {} }
  const notice = (props: Record<string, unknown>) => ({ id: 'a', type: 'notice', props })
  const section = (child: unknown) => ({ id: 'box', type: 'section', slots: { items: [child] } })

  it('names a prop that was emptied while the version does not store it', () => {
    const diff = bodyDiff([notice({ note: 'x' })], [notice({ note: 'x', heading: '' })], FIELDS)
    expect(diff.equal).toBe(false)
    expect(diff.blockList).toEqual([{ id: 'a', type: 'notice', position: 1, kinds: ['changed'], props: ['heading'] }])
  })

  it('names it on a block in a slot', () => {
    const diff = bodyDiff([section(notice({ heading: null }))], [section(notice({}))], FIELDS)
    expect(diff.blockList).toEqual([{ id: 'a', type: 'notice', position: 2, kinds: ['changed'], props: ['heading'] }])
  })

  it('names a prop one version stores and the other does not, even when the stored value is the default of today', () => {
    const diff = bodyDiff([notice({})], [notice({ heading: 'News' })], FIELDS)
    expect(diff.blockList).toEqual([{ id: 'a', type: 'notice', position: 1, kinds: ['changed'], props: ['heading'] }])
  })

  it('is equal when neither version stores the prop or both store it empty', () => {
    expect(bodyDiff([notice({ note: 'x' })], [notice({ note: 'x' })], FIELDS).equal).toBe(true)
    expect(bodyDiff([notice({ heading: '' })], [notice({ heading: null })], FIELDS).equal).toBe(true)
  })

  it('is equal when a prop without a default is empty in one version and not stored in the other', () => {
    expect(bodyDiff([notice({ note: '' })], [notice({})], FIELDS).equal).toBe(true)
  })
})
