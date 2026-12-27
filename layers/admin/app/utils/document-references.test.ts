import { describe, expect, it, vi } from 'vitest'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { documentReferences, referencePlace, type DocumentForm } from './document-references'

vi.mock('#kestrel/field-types', () => ({
  default: {
    card: { storage: 'json', schema: { type: 'object', properties: { picture: { 'x-kestrel-ref': 'media' } } } },
  },
}))

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})
const office = field('relation', { label: 'Office', relation: { collection: 'offices', many: false } })
const inside = { condition: { field: 'kind', is: 'inside' } }
const t = catalogTranslate('en')

function placesOf(form: Partial<DocumentForm>) {
  const whole: DocumentForm = { fields: {}, values: {}, blocksField: '', blocks: [], ...form }
  return documentReferences(whole).map((reference) => ({
    carrier: reference.carrier,
    ...referencePlace(reference, whole, 'en', t),
  }))
}

describe('the places of the files and entries of a document', () => {
  it('names them in fields, in lists, in rows, in blocks and in fields of a declared type', () => {
    const fields = {
      cover: field('media'),
      gallery: field('media', { options: { multiple: true } }),
      panels: field('repeater', { options: { fields: { office, card: field('card') } } }),
      body: field('blocks'),
    }
    const values = {
      cover: 'f1',
      gallery: ['f2', 'f3'],
      panels: [{ card: { picture: 'f4' } }, { office: 'o1' }],
      body: [{ id: 'b1', type: 'hero', props: { office: 'o2' } }],
    }
    expect(
      placesOf({ fields, values, blocksField: 'body', blocks: [{ name: 'hero', label: 'Hero', fields: { office } }] }),
    ).toEqual([
      { carrier: 'cover', where: 'Cover', pointer: '/cover', hiddenBy: [] },
      { carrier: 'gallery', where: 'Gallery', pointer: '/gallery/0', hiddenBy: [] },
      { carrier: 'gallery', where: 'Gallery', pointer: '/gallery/1', hiddenBy: [] },
      { carrier: 'panels', where: 'Panels › Row 1 › Card', pointer: '/panels/0/card', hiddenBy: [] },
      { carrier: 'panels', where: 'Panels › Row 2 › Office', pointer: '/panels/1/office', hiddenBy: [] },
      { carrier: 'body', where: 'Hero (position 1) › Office', pointer: '/body/0/props/office', hiddenBy: [] },
    ])
  })

  it('leads to the field that decides, in the same row or block, where a condition hides the field, and says so', () => {
    const cells = { kind: field('text', { label: 'Kind' }), office: { ...office, ...inside } }
    const fields = { ...cells, panels: field('repeater', { options: { fields: cells } }), body: field('blocks') }
    const values = {
      office: 'o1',
      panels: [{}, { office: 'o2' }],
      body: [{ id: 'b1', type: 'hero', props: { office: 'o3' } }],
    }
    expect(
      placesOf({ fields, values, blocksField: 'body', blocks: [{ name: 'hero', label: 'Hero', fields: cells }] }),
    ).toEqual([
      { carrier: 'office', where: 'Office (hidden, depends on Kind)', pointer: '/kind', hiddenBy: ['Kind'] },
      {
        carrier: 'panels',
        where: 'Panels › Row 2 › Office (hidden, depends on Kind)',
        pointer: '/panels/1/kind',
        hiddenBy: ['Kind'],
      },
      {
        carrier: 'body',
        where: 'Hero (position 1) › Office (hidden, depends on Kind)',
        pointer: '/body/0/props/kind',
        hiddenBy: ['Kind'],
      },
    ])
    expect(en['gaps.hiddenBy']).toContain('{fields}')
  })

  it('leads to the row or the block where none of the fields that decide is on screen', () => {
    const cells = { office: { ...office, ...inside }, kind: field('text', { condition: { field: 'kind', is: 'x' } }) }
    const fields = { panels: field('repeater', { options: { fields: cells } }), body: field('blocks') }
    const values = { panels: [{ office: 'o1' }], body: [{ id: 'b1', type: 'hero', props: { office: 'o2' } }] }
    expect(
      placesOf({ fields, values, blocksField: 'body', blocks: [{ name: 'hero', label: 'Hero', fields: cells }] }),
    ).toMatchObject([{ pointer: '/panels/0' }, { pointer: '/body/0' }])
  })

  it('leads past a deciding field that is hidden itself, and to the field where conditions form a circle', () => {
    const chain = {
      office: { ...office, ...inside },
      kind: field('text', { condition: { field: 'mode', is: 'x' } }),
      mode: field('text'),
    }
    expect(placesOf({ fields: chain, values: { office: 'o1' } })).toMatchObject([{ pointer: '/mode' }])
    const circle = {
      office: { ...office, ...inside },
      kind: field('text', { condition: { field: 'mode', is: 'x' } }),
      mode: field('text', { condition: { field: 'kind', is: 'x' } }),
    }
    expect(placesOf({ fields: circle, values: { office: 'o1' } })).toMatchObject([{ pointer: '/office' }])
  })
})
