import { describe, expect, it } from 'vitest'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import type { RowMemory } from '../row-memory'
import { removedTextsReader } from './removed-texts'

const field = (type: string, options?: Record<string, unknown>): SerializedField =>
  boundaryCast({ type, ...(options ? { options } : {}) }, 'json')
const rows = field('repeater', {
  fields: {
    title: field('text'),
    text: field('richtext'),
    inner: field('repeater', { fields: { text: field('richtext') } }),
  },
})
const blocks: SerializedBlock[] = [
  boundaryCast(
    {
      name: 'texts',
      fields: { first: field('richtext'), plain: field('richtext', { formats: [], headings: [] }), rows },
    },
    'json',
  ),
]
const schema = { fields: { bio: field('richtext'), name: field('text'), rows, body: field('blocks') }, blocks }

const TABLE = '<table><tbody><tr><td>Mon</td><td>9</td></tr></tbody></table>'
const AS_TEXT = '<p>Mon | 9</p>'
const PICTURE = '<p><img src="https://example.test/a.png" alt="Harbour"></p><p>Quay</p>'

const block = (id: string, props: Record<string, unknown>, slots?: Record<string, unknown>) => ({
  id,
  type: 'texts',
  props,
  ...(slots ? { slots } : {}),
})
const read = (
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  keys = Object.keys(after),
  rowMemory?: ReadonlyMap<string, RowMemory>,
  blockOrigins?: ReadonlyMap<string, string | null>,
) => removedTextsReader()({ before, after, keys, blocksField: 'body', schema, rowMemory, blockOrigins })
const compare = (...given: Parameters<typeof read>) =>
  read(...given).map(({ pointer, block: id, name, loss }) => ({
    pointer,
    block: id,
    name,
    pictures: loss.pictures.map(({ alt }) => alt),
    tables: loss.tables,
    formats: loss.formats,
  }))

describe('removedTexts', () => {
  it('finds a text of the entry whose table or picture is gone, and nothing in an unchanged one', () => {
    expect(compare({ bio: TABLE + PICTURE }, { bio: `${AS_TEXT}<p>Quay</p>` })).toEqual([
      { pointer: '/bio', block: null, name: 'bio', pictures: ['Harbour'], tables: 1, formats: [] },
    ])
    expect(compare({ bio: TABLE }, { bio: TABLE })).toEqual([])
    expect(compare({ bio: '<p>One</p>' }, { bio: '<p>Two</p>' })).toEqual([])
  })

  it('leaves out a refused link whose words were given a new address', () => {
    const before = { bio: '<p><a href="ftp://example.test/plan">Plan</a></p>' }
    expect(read(before, { bio: '<p>Plan here</p>' })).toMatchObject([
      { loss: { links: [{ text: 'Plan', address: 'ftp://example.test/plan' }] } },
    ])
    expect(read(before, { bio: '<p><a href="https://example.test/plan">Plan</a> here</p>' })).toEqual([])
  })

  it('does not take another link with the same words, stored with a good address, for the new address of a refused one', () => {
    const good = '<a href="https://example.test/prices">More</a>'
    const before = { bio: `<p>${good} <a href="ftp://example.test/plan">More</a></p>` }
    const lost = [{ loss: { links: [{ text: 'More', address: 'ftp://example.test/plan' }] } }]
    expect(read(before, { bio: `<p>${good} More x</p>` })).toMatchObject(lost)
    expect(read(before, { bio: '<p><a href="https://example.test/list">More</a> More</p>' })).toMatchObject(lost)
    expect(read(before, { bio: `<p>${good} <a href="https://example.test/plan">More</a></p>` })).toEqual([])
  })

  it('finds an alignment the editor dropped, and none that the person editing took away', () => {
    expect(read({ bio: '<div style="text-align: center">Quay</div>' }, { bio: '<p>Quay x</p>' })).toMatchObject([
      { loss: { alignment: true } },
    ])
    expect(read({ bio: '<p style="text-align: center">Quay</p>' }, { bio: '<p>Quay</p>' })).toEqual([])
    expect(
      read({ bio: '<p style="text-align: center">Quay</p>' }, { bio: '<p style="text-align: center">Quay x</p>' }),
    ).toEqual([])
  })

  it('finds a text that was emptied', () => {
    expect(compare({ bio: PICTURE }, { bio: null })).toHaveLength(1)
  })

  it('leaves out what a save does not send', () => {
    expect(compare({ bio: TABLE, name: 'a' }, { bio: AS_TEXT, name: 'b' }, ['name'])).toEqual([])
    expect(
      compare({ body: [block('a', { first: TABLE })] }, { body: [block('a', { first: AS_TEXT })] }, ['name']),
    ).toEqual([])
  })

  it('leaves out what the new value still holds, such as a version put into the form', () => {
    expect(compare({ bio: TABLE + PICTURE }, { bio: `<p>New</p>${TABLE}${PICTURE}` })).toEqual([])
    expect(compare({ bio: TABLE + TABLE }, { bio: TABLE })[0]).toMatchObject({ tables: 1 })
  })

  it('names the formats the field of the block does not offer', () => {
    expect(
      compare(
        { body: [block('a', { plain: '<p><strong>One</strong></p>' })] },
        { body: [block('a', { plain: '<p>One two</p>' })] },
      ),
    ).toEqual([
      {
        pointer: '/body/0/props/plain',
        block: 'a',
        name: 'plain',
        pictures: [],
        tables: 0,
        formats: ['richtext.bold'],
      },
    ])
  })

  it('finds a block by its id wherever it moved, and takes a deleted one for removed on purpose', () => {
    const before = { body: [block('a', { first: TABLE }), block('b', {}, { main: [block('c', { first: PICTURE })] })] }
    const after = { body: [block('b', {}, { main: [block('x', {}), block('a', { first: AS_TEXT })] })] }
    expect(compare(before, after)).toEqual([
      { pointer: '/body/0/slots/main/1/props/first', block: 'a', name: 'first', pictures: [], tables: 1, formats: [] },
    ])
  })

  it('finds the copy of a deleted block, but not one that is new, and nothing while the block itself is still there', () => {
    const wordless = '<p><img src="https://example.test/a.png" alt=""></p>'
    const before = { body: [block('a', { first: wordless }), block('b', { first: '<p>Gate</p>' })] }
    const after = { body: [block('b', { first: '<p>Gate</p>' }), block('d', { first: '<p>Quay</p>' })] }
    const from = (...origins: [string, string | null][]) =>
      read(before, after, ['body'], undefined, new Map(origins)).map(({ pointer, block: id }) => ({
        pointer,
        block: id,
      }))
    expect(from(['c', 'a'], ['d', 'c'])).toEqual([{ pointer: '/body/1/props/first', block: 'd' }])
    expect(from(['d', 'b'])).toEqual([])
    expect(from(['d', null])).toEqual([])
    expect(
      read(
        before,
        { body: [...before.body, block('d', { first: '<p>Quay</p>' })] },
        ['body'],
        undefined,
        new Map([['d', 'a']]),
      ),
    ).toEqual([])
  })

  it('goes by the words of a block nobody knows the origin of, such as one of a restored draft', () => {
    const before = { body: [block('a', { first: TABLE })] }
    expect(read(before, { body: [block('x', { first: '<p>Mon | 10</p>' })] })).toMatchObject([
      { pointer: '/body/0/props/first', block: 'x' },
    ])
    expect(read(before, { body: [block('x', { first: '<p>Quay</p>' })] })).toEqual([])
    expect(read(before, { body: [{ ...block('x', { first: '<p>Mon | 10</p>' }), type: 'other' }] })).toEqual([])
  })

  it('gives each text a place of its own that stays while others move', () => {
    const picture = (text: string) => ({ text: `<p>${text}</p>` })
    const old = [{ text: PICTURE }, { text: PICTURE }]
    const memory = (now: unknown[], keys: number[]): ReadonlyMap<string, RowMemory> =>
      new Map([
        [
          'rows/rows',
          boundaryCast<RowMemory>({ stored: { rows: old, keys: [0, 1] }, rows: now, keys, next: 9, open: [] }, 'json'),
        ],
      ])
    const places = (now: unknown[], keys: number[]) =>
      read({ rows: old }, { rows: now }, ['rows'], memory(now, keys)).map(({ place }) => place)
    const [first, second] = places([picture('one'), picture('two')], [0, 1])
    expect(first).not.toBe(second)
    expect(places([{ text: '<p>New</p>' }, picture('two')], [5, 1])).toEqual([second])
  })

  it('finds the row of a repeater, also in a row, after others were removed or moved', () => {
    const before = {
      rows: [
        { title: 'one', text: '<p>One</p>' },
        { title: 'two', text: TABLE, inner: [{ text: PICTURE }] },
      ],
    }
    expect(compare(before, { rows: [{ title: 'two', text: TABLE, inner: [{ text: '<p>Quay wall</p>' }] }] })).toEqual([
      { pointer: '/rows/0/inner/0/text', block: null, name: 'text', pictures: ['Harbour'], tables: 0, formats: [] },
    ])
    expect(compare(before, { rows: [{ title: 'one', text: '<p>One</p>' }] })).toEqual([])
    expect(compare(before, { rows: [{ title: 'one more', text: '<p>One</p>' }] })).toEqual([])
  })

  it('tells whether every word is kept, whatever was added', () => {
    const words = (after: string | null) =>
      read({ bio: `<p>Open</p>${TABLE}` }, { bio: after }).map(({ keepsWords }) => keepsWords)
    expect(words(`<p>Open now</p>${AS_TEXT}`)).toEqual([true])
    expect(words('<p>Open</p>')).toEqual([false])
    expect(words(null)).toEqual([false])
  })

  it('finds the row of a repeater by the key the form gives it, also in a row of a block', () => {
    const picture = '<p><img src="https://example.test/a.png" alt="Harbour"></p>'
    const memory = (stored: unknown[], keys: number[], now: unknown[], left: number[]): RowMemory =>
      boundaryCast({ stored: { rows: stored, keys }, rows: now, keys: left, next: 9, open: [] }, 'json')
    const old = [
      { title: '', text: picture },
      { title: '', text: TABLE },
    ]
    const now = [{ title: 'Mon 9', text: '<p>Mon 9</p>' }]
    expect(compare({ rows: old }, { rows: now })).toMatchObject([{ tables: 1, pictures: [] }])
    expect(
      compare({ rows: old }, { rows: now }, ['rows'], new Map([['rows/rows', memory(old, [0, 1], now, [0])]])),
    ).toMatchObject([{ pointer: '/rows/0/text', tables: 0, pictures: ['Harbour'] }])

    const outer = { inner: old }
    const inBlock = (inner: unknown[]) => ({ body: [block('a', { rows: [{ ...outer, inner }] })] })
    const rowMemory = new Map([
      ['blocks:a/rows', memory([outer], [4], [{ inner: now }], [4])],
      ['blocks:a/rows#4/inner', memory(old, [0, 1], now, [0])],
    ])
    expect(compare(inBlock(old), inBlock(now), ['body'], rowMemory)).toMatchObject([
      { pointer: '/body/0/props/rows/0/inner/0/text', pictures: ['Harbour'], tables: 0 },
    ])
  })

  it('tells blocks without an id apart by their place', () => {
    expect(
      compare(
        { body: [{ type: 'texts', props: { first: TABLE } }] },
        { body: [{ type: 'texts', props: { first: AS_TEXT } }] },
      ),
    ).toHaveLength(1)
  })
})
