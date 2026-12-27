import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { blockPlace, gapMarks, nestedGaps, rowPlace } from './gap-marks'

const t = catalogTranslate('en')
const field = (type: string, over: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: true,
  unique: false,
  localized: false,
  ...over,
})
const rowFields = { when: field('dateRange'), from: field('text'), to: field('text') }
const form = {
  fields: {
    body: field('blocks', { required: false }),
    dates: field('repeater', { required: false, options: { fields: rowFields } }),
  },
  blocks: boundaryCast<SerializedBlock[]>([{ name: 'event', fields: rowFields }], 'json'),
  blocksField: 'body',
}
const marked = (row: Record<string, unknown>) => {
  const body = [{ id: 'b1', type: 'event', props: row }]
  return nestedGaps(form, { body, dates: [row] }, body, t, 'en')
}
const required = t('validation.required')
const both = t('validation.dateRangeBothEnds')

describe('the marks of empty required places', () => {
  it('stand on a range in a row or block as a whole', () => {
    const marks = marked({ when: { from: null, to: null }, from: 'a', to: 'b' })
    expect(marks.rows.dates).toEqual({ 0: { fields: { when: required } } })
    expect(marks.blocks.get('b1')).toEqual([{ field: 'when', message: required }])
  })

  it('ask for both ends of a range that has one', () => {
    const marks = marked({ when: { from: '2026-01-01', to: null }, from: 'a', to: 'b' })
    expect(marks.rows.dates).toEqual({ 0: { fields: { when: both } } })
    expect(marks.blocks.get('b1')).toEqual([{ field: 'when', message: both }])
  })

  it('read a field named after an end as the field it is', () => {
    const marks = marked({ when: { from: '2026-01-01', to: '2026-01-02' }, from: '', to: '' })
    expect(marks.rows.dates).toEqual({ 0: { fields: { from: required, to: required } } })
    expect(marks.blocks.get('b1')).toEqual([
      { field: 'from', message: required },
      { field: 'to', message: required },
    ])
  })
})

describe('the mark of an empty part of a composite value', () => {
  const rows = { card: field('card') }
  const composite = {
    fields: { body: field('blocks', { required: false }), links: field('repeater', { options: { fields: rows } }) },
    blocks: boundaryCast<SerializedBlock[]>(
      [{ name: 'teaser', fields: { ...rows, items: field('repeater', { options: { fields: rows } }) } }],
      'json',
    ),
    blocksField: 'body',
  }
  const of = (...paths: string[]) => gapMarks(paths, composite, [{ id: 'b1', type: 'teaser', props: {} }], t, 'en')

  it('stands on the field of its row, once for all parts', () => {
    expect(of('/links/0/card/title', '/links/0/card/text').rows).toEqual({
      links: { 0: { fields: { card: required } } },
    })
  })

  it('stands on the field of its row in a block, once for all parts', () => {
    expect(of('/body/0/props/items/0/card/title', '/body/0/props/items/0/card/text').blocks.get('b1')).toEqual([
      { field: 'items', message: required, path: ['0', 'card'] },
    ])
    expect(of('/body/0/props/card/title', '/body/0/props/card/text').blocks.get('b1')).toEqual([
      { field: 'card', message: required },
    ])
  })

  it('is left out where a row has no such field', () => {
    const marks = of('/links/0/colour', '/body/0/props/items/0/colour')
    expect(marks.rows).toEqual({})
    expect([...marks.blocks]).toEqual([])
  })

  it('is left out where the block type has no such field', () => {
    expect([...of('/body/0/props/colour', '/body/0/props/colour/dark').blocks]).toEqual([])
  })
})

describe('blockPlace', () => {
  const defs = boundaryCast<SerializedBlock[]>([{ name: 'teaser', fields: { title: field('text') } }], 'json')
  const at = (pointer: string, message = 'refused') =>
    blockPlace(
      t,
      'en',
      defs,
      [
        { id: 'b1', type: 'teaser', props: {} },
        { id: 'b2', type: 'gone', props: {} },
      ],
      { pointer, message, worded: true },
    )

  it('is nothing for a property the type of the block has not', () => {
    expect([at('/0/props/colour'), at('/0/props/colour/dark')]).toEqual([null, null])
  })

  it('is the block where only the message names a property its type has not', () => {
    expect(at('/0/props', "must have required property 'colour'")).toMatchObject({ blockId: 'b1' })
  })

  it('is the property where the type of the block is not known', () => {
    expect(at('/1/props/colour')).toMatchObject({ blockId: 'b2', field: 'colour' })
  })
})

describe('rowPlace', () => {
  const steps = field('repeater', { options: { fields: { title: field('text'), files: field('media') } } })
  const fields = {
    facts: field('repeater', { options: { fields: { fact: field('text') } } }),
    links: field('repeater', { options: { fields: { label: field('text'), link: field('link'), steps } } }),
    title: field('text'),
  }
  const at = (path: string, name = 'links') => rowPlace(fields, name, path.split('/').slice(1))?.join('/') ?? null

  it('is the row or its field, also in a list inside a row', () => {
    expect(['/2', '/2/label', '/2/steps', '/2/steps/0', '/2/steps/0/title'].map((path) => at(path))).toEqual([
      '2',
      '2/label',
      '2/steps',
      '2/steps/0',
      '2/steps/0/title',
    ])
  })

  it('is the field for a path into its value', () => {
    expect(['/0/link/url', '/0/steps/1/files/3'].map((path) => at(path))).toEqual(['0/link', '0/steps/1/files'])
  })

  it('is nothing for a path to no row or to no field of the row', () => {
    expect(['/label', '/0/fact', '/0/steps/title', '/0/steps/0/label'].map((path) => at(path))).toEqual([
      null,
      null,
      null,
      null,
    ])
    expect([at('/0/label', 'facts'), at('/0/label', 'title'), at('/0/label', 'notes')]).toEqual([null, null, null])
  })
})
