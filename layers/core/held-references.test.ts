import { describe, expect, it } from 'vitest'
import { ACCEPT_KEYWORD, REF_KEYWORD } from '@michaelthielemann/kestrel-references-default/impl'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'
import { blockReferences, heldReferences, withoutReferences, type HeldReference } from './held-references'

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})
const office = field('relation', { relation: { collection: 'offices', many: false } })
const steps = field('repeater', {
  options: {
    fields: {
      icon: field('media', { options: { accept: 'image' } }),
      offices: field('relation', { relation: { collection: 'offices', many: true } }),
    },
  },
})
const panels = field('repeater', {
  options: {
    fields: { heading: field('text'), files: field('media', { options: { multiple: true } }), office, steps },
  },
})

const brief = (references: readonly HeldReference[]) =>
  references.map(({ path, item, target, id }) => [
    [...path, ...(item === undefined ? [] : [item])].join('/'),
    target,
    id,
  ])

describe('the files and entries a document holds', () => {
  it('names those of the fields and of the rows of a repeater, at any depth, with the place of each', () => {
    const values = {
      cover: 'f0',
      office: 'o0',
      gallery: ['f8', 'f9'],
      panels: [
        { heading: 'Low tide', files: ['f1', 'f2'] },
        { office: 'o1', steps: [{}, { icon: 'f3', offices: ['o2'] }] },
      ],
    }
    const fields = { cover: field('media'), office, gallery: field('media', { options: { multiple: true } }), panels }
    expect(brief(heldReferences(fields, values, {}))).toEqual([
      ['cover', 'media', 'f0'],
      ['office', 'offices', 'o0'],
      ['gallery/0', 'media', 'f8'],
      ['gallery/1', 'media', 'f9'],
      ['panels/0/files/0', 'media', 'f1'],
      ['panels/0/files/1', 'media', 'f2'],
      ['panels/1/office', 'offices', 'o1'],
      ['panels/1/steps/1/icon', 'media', 'f3'],
      ['panels/1/steps/1/offices', 'offices', 'o2'],
    ])
  })

  it('leaves out empty values and rows that are none', () => {
    expect(
      heldReferences({ office, panels }, { office: '', panels: [{ files: [], office: null }, null, 'text'] }, {}),
    ).toEqual([])
    expect(heldReferences({ office }, null, {})).toEqual([])
  })

  it('gives the media types a file field accepts, and none for one that takes every file or for an entry', () => {
    const values = { panels: [{ files: ['f1'], office: 'o1', steps: [{ icon: 'f2' }] }] }
    expect(heldReferences({ panels }, values, {}).map(({ id, accept }) => [id, accept])).toEqual([
      ['f1', null],
      ['o1', null],
      ['f2', ['image/*']],
    ])
  })

  it('names the outermost field a condition hides', () => {
    const inside = { condition: { field: 'kind', is: 'inside' } }
    const row = field('repeater', { options: { fields: { kind: field('text'), office: { ...office, ...inside } } } })
    const values = {
      kind: '',
      shown: [
        { kind: 'outside', office: 'o1' },
        { kind: 'inside', office: 'o2' },
      ],
      covered: [{ kind: 'inside', office: 'o3' }],
    }
    const found = heldReferences({ shown: row, covered: { ...row, ...inside } }, values, {})
    expect(found.map(({ id, hidden }) => [id, hidden?.path])).toEqual([
      ['o1', ['shown', 0, 'office']],
      ['o2', undefined],
      ['o3', ['covered']],
    ])
  })

  it('reads the positions the schema of a declared field type marks', () => {
    const file = { type: 'string', [REF_KEYWORD]: 'media', [ACCEPT_KEYWORD]: ['image/*'] }
    const types = {
      card: {
        schema: {
          type: 'object',
          properties: {
            picture: { $ref: '#/$defs/file' },
            note: { type: 'string' },
            more: { type: 'array', items: { [REF_KEYWORD]: 'offices' } },
            inner: { $ref: '#/$defs/nested' },
          },
          $defs: {
            file,
            nested: {
              type: 'object',
              properties: { picture: { $ref: '#/$defs/file' }, inner: { $ref: '#/$defs/nested' } },
            },
          },
        },
      },
      either: {
        schema: {
          oneOf: [
            { type: 'object', properties: { type: { const: 'a' }, id: { [REF_KEYWORD]: 'offices' } } },
            { type: 'object', properties: { type: { const: 'b' }, id: { type: 'string' } } },
          ],
        },
      },
      plain: { schema: { type: 'object' } },
    }
    const values = {
      card: { picture: 'f1', note: 'f2', more: ['o1', 'o1'], inner: { inner: { picture: 'f3' } } },
      rows: [{ either: { type: 'a', id: 'o2' } }, { either: { type: 'b', id: 'o3' } }, { plain: { id: 'o4' } }],
    }
    const fields = {
      card: field('card'),
      rows: field('repeater', { options: { fields: { either: field('either'), plain: field('plain') } } }),
    }
    expect(
      heldReferences(fields, values, types).map(({ path, within, target, id, accept }) => [
        path.join('/'),
        within?.join('/'),
        target,
        id,
        accept,
      ]),
    ).toEqual([
      ['card', 'picture', 'media', 'f1', ['image/*']],
      ['card', 'more/0', 'offices', 'o1', null],
      ['card', 'more/1', 'offices', 'o1', null],
      ['card', 'inner/inner/picture', 'media', 'f3', ['image/*']],
      ['rows/0/either', 'id', 'offices', 'o2', null],
    ])
  })

  it('names a file once for each place of a declared field type, with the media types that place accepts', () => {
    const file = (accept: string) => ({ type: 'string', [REF_KEYWORD]: 'media', [ACCEPT_KEYWORD]: [accept] })
    const types = {
      leaflet: {
        schema: { type: 'object', properties: { poster: file('image/*'), download: file('application/pdf') } },
      },
    }
    for (const leaflet of [
      { poster: 'f1', download: 'f1' },
      { download: 'f1', poster: 'f1' },
    ]) {
      const found = heldReferences({ leaflet: field('leaflet') }, { leaflet }, types).map(({ within, id, accept }) => [
        within,
        id,
        accept,
      ])
      expect(found.sort()).toEqual([
        [['download'], 'f1', ['application/pdf']],
        [['poster'], 'f1', ['image/*']],
      ])
    }
  })

  it('reads a value by the schemas that judge it, and by every branch of its type where none fits', () => {
    const media = { type: 'string', [REF_KEYWORD]: 'media' }
    const rest = { type: 'string', [REF_KEYWORD]: 'offices' }
    const types = {
      plans: { schema: { type: 'object', patternProperties: { '^file_': media }, additionalProperties: rest } },
      pair: { schema: { type: 'array', prefixItems: [media], items: rest } },
      either: {
        schema: {
          oneOf: [
            { type: 'object', properties: { type: { const: 'file' }, id: media } },
            { type: 'object', properties: { type: { const: 'text' }, id: { type: 'string' } } },
          ],
        },
      },
    }
    const targets = (type: keyof typeof types, value: unknown) =>
      heldReferences({ place: field(type) }, { place: value }, types).map(({ target, id }) => [target, id])
    expect(targets('plans', { file_plan: 'f1', harbour: 'o1' })).toEqual([
      ['media', 'f1'],
      ['offices', 'o1'],
    ])
    expect(targets('pair', ['f1', 'o1'])).toEqual([
      ['media', 'f1'],
      ['offices', 'o1'],
    ])
    expect(targets('either', { type: 'text', id: 'f1' })).toEqual([])
    expect(targets('either', { type: 'picture', id: 'f1' })).toEqual([['media', 'f1']])
  })

  it('names those of blocks at any depth of slots, and takes the default of a prop into account for its conditions', () => {
    const hero: SerializedBlock = {
      name: 'hero',
      slots: ['main'],
      fields: {
        kind: field('text', { default: 'inside' }),
        office: { ...office, condition: { field: 'kind', is: 'inside' } },
        picture: { ...field('media'), condition: { field: 'kind', is: 'outside' } },
      },
    }
    const nodes = [
      {
        id: 'b1',
        type: 'hero',
        props: { office: 'o1', picture: 'f1' },
        slots: { main: [{ type: 'hero', props: { office: 'o2' } }] },
      },
      { id: 'b2', type: 'gone', props: { office: 'o3' } },
    ]
    const found = blockReferences(new Map([['hero', hero]]), nodes, {}, ['body'])
    expect(
      found.map(({ path, id, block, blockId, hidden }) => [path.join('/'), id, block, blockId, hidden !== undefined]),
    ).toEqual([
      ['body/0/props/office', 'o1', 'hero', 'b1', false],
      ['body/0/props/picture', 'f1', 'hero', 'b1', true],
      ['body/0/slots/main/0/props/office', 'o2', 'hero', undefined, false],
    ])
  })
})

describe('values without some of the files and entries they hold', () => {
  const picture = { type: 'string', [REF_KEYWORD]: 'media' }
  const types = {
    figure: { schema: { type: 'object', properties: { picture, more: { type: 'array', items: picture } } } },
    file: { schema: picture },
  }
  const fields = {
    cover: field('media'),
    gallery: field('media', { options: { multiple: true } }),
    panels,
    figure: field('figure'),
    file: field('file'),
  }
  const values = {
    cover: 'f1',
    title: 'Low tide',
    gallery: ['f1', 'f2', 'f1'],
    file: 'f1',
    panels: [
      { heading: 'Harbour', files: ['f2', 'f1'], office: 'o1', steps: [{ icon: 'f1', offices: ['o1', 'o2'] }] },
      { files: ['f1'] },
    ],
    figure: { picture: 'f2', more: ['f1', 'f2'] },
  }
  const without = (gone: string, own: Record<string, unknown> = values) =>
    withoutReferences(
      own,
      heldReferences(fields, own, types).filter(({ id }) => id === gone),
    )

  it('takes each out of its list and empties the field that holds one, and leaves everything beside them', () => {
    const before = structuredClone(values)
    expect(without('f1')).toEqual({
      cover: null,
      title: 'Low tide',
      gallery: ['f2'],
      file: null,
      panels: [
        { heading: 'Harbour', files: ['f2'], office: 'o1', steps: [{ icon: null, offices: ['o1', 'o2'] }] },
        { files: [] },
      ],
      figure: { picture: 'f2', more: ['f2'] },
    })
    expect(without('o1', { panels: values.panels })).toEqual({
      panels: [
        { heading: 'Harbour', files: ['f2', 'f1'], office: null, steps: [{ icon: 'f1', offices: ['o2'] }] },
        { files: ['f1'] },
      ],
    })
    expect(values).toEqual(before)
  })

  it('gives none where one is a member of an object of a declared type', () => {
    expect(without('f2')).toBeUndefined()
  })
})
