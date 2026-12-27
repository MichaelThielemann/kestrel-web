import { describe, expect, it, vi } from 'vitest'
import type { DataFile, DataItem } from '@michaelthielemann/kestrel-delivery-static/data-format'
import { orderByField, parseDataFile, readEntries, richtextToText, textAt } from './collection-items'

const file = (over: Partial<DataFile> = {}): DataFile => ({
  version: 1,
  collection: 'team',
  locale: 'de',
  total: 1,
  files: 1,
  revision: 'r1',
  items: [{ id: 'a' }],
  ...over,
})

describe('parseDataFile', () => {
  it('takes a version 1 file and ignores members it does not know', () => {
    expect(parseDataFile({ ...file(), later: true })?.items).toEqual([{ id: 'a' }])
  })

  it('refuses another version, and anything that is no data file', () => {
    for (const value of [
      null,
      {},
      { ...file(), version: 2 },
      { ...file(), items: 'a' },
      { ...file(), total: '1' },
      { ...file(), revision: 1 },
    ])
      expect(parseDataFile(value)).toBeNull()
  })

  it('leaves out an entry without an id', () => {
    expect(parseDataFile({ ...file(), items: [{ id: 'a' }, { name: 'B' }, null] })?.items).toEqual([{ id: 'a' }])
  })
})

describe('readEntries', () => {
  const parts = (revision: string) =>
    [1, 2, 3].map((part) =>
      file({
        total: 5,
        files: 3,
        revision,
        items: (part === 3 ? [`${part}a`] : [`${part}a`, `${part}b`]).map((id) => ({ id })),
      }),
    )

  it('reads the parts that hold the wanted entries, and no more', async () => {
    const read = vi.fn((part: number) => Promise.resolve(parts('r1')[part - 1] ?? null))
    expect(await readEntries(read, 2)).toEqual({
      items: [{ id: '1a' }, { id: '1b' }],
      complete: false,
      total: 5,
      revision: 'r1',
    })
    expect(read.mock.calls.map(([part]) => part)).toEqual([1])
    expect((await readEntries(read, 3))?.items).toHaveLength(4)
    const all = await readEntries(read, Number.POSITIVE_INFINITY)
    expect([all?.complete, all?.total, all?.items.at(-1)]).toEqual([true, 5, { id: '3a' }])
  })

  it('answers null when the collection has no data file', async () => {
    expect(await readEntries(() => Promise.resolve(null), 10)).toBeNull()
  })

  it('starts over once when it meets two exports, or a part that is gone', async () => {
    for (const odd of [parts('r0')[1]!, null]) {
      const read = vi.fn((part: number, renew: boolean) =>
        Promise.resolve(!renew && part === 2 ? odd : (parts('r1')[part - 1] ?? null)),
      )
      expect((await readEntries(read, Number.POSITIVE_INFINITY))?.items.map(({ id }) => id)).toEqual([
        '1a',
        '1b',
        '2a',
        '2b',
        '3a',
      ])
      expect(read.mock.calls.filter(([, renew]) => renew)).toHaveLength(3)
    }
  })

  it('fails when the files change again while it starts over', async () => {
    await expect(
      readEntries((part) => Promise.resolve(parts(`r${part}`)[part - 1] ?? null), Number.POSITIVE_INFINITY),
    ).rejects.toThrow('changed twice')
  })

  it('reads an empty collection as one without entries', async () => {
    expect(await readEntries(() => Promise.resolve(file({ total: 0, items: [] })), 10)).toEqual({
      items: [],
      complete: true,
      total: 0,
      revision: 'r1',
    })
  })
})

describe('textAt', () => {
  const item: DataItem = {
    id: 'a',
    name: 'R&D <intern>',
    bio: '<p>Plant &amp; baut</p><ul><li>Brücken</li><li>Stege&nbsp;A&#8209;Z</li></ul>',
    department: { id: 'd', name: 'Bau' },
    floor: 3,
    photo: null,
  }

  it('reads a text, one of a referenced entry, and nothing where there is none', () => {
    expect(textAt(item, 'name')).toBe('R&D <intern>')
    expect(textAt(item, 'department.name')).toBe('Bau')
    for (const path of ['floor', 'photo', 'photo.alt', 'department', 'later.name'])
      expect(textAt(item, path), path).toBe('')
  })

  it('reads rich text without its markup', () => {
    expect(textAt(item, 'bio')).toBe('Plant & baut Brücken Stege A\u2011Z')
  })
})

describe('richtextToText', () => {
  it('parts blocks and line breaks, and keeps a word with markup inside in one piece', () => {
    expect(richtextToText('<h2>Ablauf</h2><p>Erst<br>dann <strong>Bau</strong>antrag</p>')).toBe(
      'Ablauf Erst dann Bauantrag',
    )
  })

  it('leaves an entity it does not know, and a cut tag, out of trouble', () => {
    expect(richtextToText('<p>&hellip; &#0; a &lt;b&gt;</p><p')).toBe('&hellip; &#0; a <b>')
  })
})

describe('orderByField', () => {
  const sorted = (items: DataItem[], field: string, locale = 'de') =>
    [...items].sort(orderByField(field, locale)).map(({ id }) => id)

  it('orders text by the language, and numbers and dates by value', () => {
    expect(
      sorted(
        [
          { id: 'z', name: 'Zander' },
          { id: 'o', name: 'Öhler' },
          { id: 'p', name: 'Peters' },
        ],
        'name',
      ),
    ).toEqual(['o', 'p', 'z'])
    expect(
      sorted(
        [
          { id: 'ten', floor: 10 },
          { id: 'nine', floor: 9 },
        ],
        'floor',
      ),
    ).toEqual(['nine', 'ten'])
    expect(
      sorted(
        [
          { id: 'yes', open: true },
          { id: 'no', open: false },
        ],
        'open',
      ),
    ).toEqual(['no', 'yes'])
  })

  it('puts entries without a value last, also in descending order', () => {
    const items = [
      { id: 'none', floor: null },
      { id: 'one', floor: 1 },
      { id: 'two', floor: 2 },
    ]
    expect(sorted(items, 'floor')).toEqual(['one', 'two', 'none'])
    expect(sorted(items, '-floor')).toEqual(['two', 'one', 'none'])
  })

  it('orders by plain rules for a language the browser does not know', () => {
    expect(
      sorted(
        [
          { id: 'b', name: 'b' },
          { id: 'a', name: 'a' },
        ],
        'name',
        'not a language',
      ),
    ).toEqual(['a', 'b'])
  })
})
