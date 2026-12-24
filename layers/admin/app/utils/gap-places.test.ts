import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { gapGroups, gapPlaces } from './gap-places'

const t = catalogTranslate('en')
const field = (type: string, label: string, options?: Record<string, unknown>) => boundaryCast<SerializedField>({ type, label, required: true, unique: false, ...(options ? { options } : {}) }, 'json')
const schema = {
  fields: { title: field('text', 'Title'), body: field('blocks', 'Body'), days: field('repeater', 'Days', { fields: { label: field('text', 'Label') } }) },
  blocks: [
    boundaryCast<SerializedBlock>({ name: 'teaser', label: 'Teaser', fields: { heading: field('text', 'Heading') } }, 'json'),
    boundaryCast<SerializedBlock>({ name: 'columns', label: 'Columns', slots: ['main'], fields: {} }, 'json'),
  ],
}
const document = {
  body: [
    { id: 'a', type: 'columns', props: {}, slots: { main: [{ id: 'b', type: 'teaser', props: {} }] } },
    { id: 'c', type: 'teaser', props: {} },
  ],
}
const named = (paths: string[], total = paths.length, locale?: string) => gapPlaces([{ paths, total, ...(locale ? { locale } : {}) }], document, schema, 'en', t)

describe('gapPlaces', () => {
  it('names a field, a row and a block in a slot by their labels', () => {
    expect(named(['/title', '/days/1/label', '/body/0/slots/main/0/props/heading']).places).toBe('Title, Days › Row 2 › Label, Columns › Teaser › Heading')
  })

  it('names up to three places and counts the rest from the total', () => {
    expect(named(['/title', '/body/1/props/heading', '/days/0/label', '/days/1/label'], 9).places).toBe('Title, Teaser › Heading, Days › Row 1 › Label and 6 more')
  })

  it('numbers a block the document does not hold and leaves out the field name inside it', () => {
    expect(named(['/body/5/props/heading', '/body/0/slots/main/4/props/heading']).places).toBe('Body › Block 6, Columns › Block 5')
  })

  it('hands the one language to the sentence and names several in the places', () => {
    expect(named(['/title'], 1, 'de')).toEqual({ locale: 'DE', places: 'Title' })
    expect(gapPlaces([{ locale: 'de', paths: ['/title'], total: 1 }, { locale: 'en', paths: ['/title'], total: 1 }], document, schema, 'en', t)).toEqual({ places: 'DE: Title; EN: Title' })
  })

  it('reads the groups of an answer and nothing else', () => {
    expect(gapGroups([{ locale: 'de', paths: ['/title'], total: 1 }, { paths: 'x' }, null])).toEqual([{ locale: 'de', paths: ['/title'], total: 1 }])
    expect(gapGroups(undefined)).toEqual([])
  })
})
