import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { tempDir } from '../../test-setup/temp-dir.ts'
import { blockSchema } from './block-schema'
import { linkValueSchema } from './block-shape'
import { orNull } from './declared-schema'
import {
  collectionFieldSchemas,
  fieldBoundSchemas,
  referenceAccept,
  referenceFields,
  shippedFieldBounds,
} from './field-bounds'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import type { FieldTypes } from './field-types'
import { fieldBoundSchemaMismatches } from './pipelines/field-bound-schemas'
import { checkPreset, presetSchemas, referenceAccept as presetReferenceAccept, type PresetOptions } from './pipelines'

const uiOf = (value: Record<string, unknown>) => boundaryCast<PresetOptions['collectionsUi']>(value, 'host')

const types = {
  pages: {
    kind: 'multi' as const,
    fields: {
      slug: { type: 'slug' },
      title: { type: 'text' },
      status: { type: 'enum', options: ['draft', 'finished', 'published'] },
      body: { type: 'json' },
      score: { type: 'number' },
      tags: { type: 'json' },
      gallery: { type: 'json' },
      picks: { type: 'json' },
      cover: { type: 'ref', to: 'media' },
      banner: { type: 'ref', to: 'media' },
      clip: { type: 'ref', to: 'media' },
      logo: { type: 'ref', to: 'media' },
      parent: { type: 'ref', to: 'pages' },
    },
  },
}

const noRows = { type: 'object', properties: {}, additionalProperties: false }
const choices = [{ value: 'a' }, { value: 'b' }]
const oneOfThem = { type: 'string', enum: ['a', 'b'], 'x-kestrel-choice': true }
const unbounded = { type: ['integer', 'null'] }

const ui = {
  pages: {
    fieldOverrides: {
      title: { options: { minLength: 2, maxLength: 80 } },
      score: { options: { min: 1, max: 10 } },
      tags: { type: 'repeater', options: { min: 1, max: 4, fields: {} } },
      gallery: { type: 'media', options: { multiple: true, max: 6 } },
      picks: { type: 'choice', options: { multiple: true, max: 2, choices } },
      cover: { options: { accept: ['video/*', 'Image/PNG'] } },
      banner: { options: { accept: 'any' } },
      clip: { options: { accept: 'video' } },
    },
  },
}

describe('fieldBoundSchemas', () => {
  it('states the length of a text, min and max of a number and the entries of a list a json field is shown as', () => {
    expect(fieldBoundSchemas(types, ui)).toEqual({
      'pages.title': { type: ['string', 'null'], maxLength: 80, if: { minLength: 1 }, then: { minLength: 2 } },
      'pages.score': { type: ['integer', 'null'], minimum: 1, maximum: 10 },
      'pages.tags': { type: ['array', 'null'], maxItems: 4, items: noRows },
      'pages.gallery': { type: ['array', 'null'], items: { type: 'string', 'x-kestrel-ref': 'media' }, maxItems: 6 },
      'pages.picks': { type: ['array', 'null'], items: oneOfThem, maxItems: 2 },
    })
  })

  it('states the media type each file of a list of media accepts next to the reference to the media target', () => {
    const listed = {
      pages: {
        fieldOverrides: {
          gallery: { type: 'media', options: { multiple: true, accept: 'image' } },
          tags: { type: 'media', options: { multiple: true } },
        },
      },
    }
    const schemas = fieldBoundSchemas(types, listed)
    expect(schemas['pages.gallery']).toEqual({
      type: ['array', 'null'],
      items: { type: 'string', 'x-kestrel-ref': 'media', 'x-kestrel-accept': ['image/*'] },
    })
    expect(schemas['pages.tags']).toEqual({
      type: ['array', 'null'],
      items: { type: 'string', 'x-kestrel-ref': 'media' },
    })
  })

  it('states the fewest entries of each list and the shortest text for a value that is not empty, and none that every such value meets', () => {
    const least = (min: number) => ({
      pages: {
        fieldOverrides: {
          title: { options: { minLength: min } },
          tags: { type: 'repeater', options: { min, fields: {} } },
          gallery: { type: 'media', options: { multiple: true, min } },
          picks: { type: 'choice', options: { multiple: true, min, choices } },
        },
      },
    })
    const fewest = { if: { minItems: 1 }, then: { minItems: 3 } }
    expect(fieldBoundSchemas(types, least(3))).toMatchObject({
      'pages.title': { if: { minLength: 1 }, then: { minLength: 3 } },
      'pages.tags': fewest,
      'pages.gallery': fewest,
      'pages.picks': fewest,
    })
    const one = fieldBoundSchemas(types, least(1))
    expect(Object.keys(one).sort()).toEqual(['pages.gallery', 'pages.picks', 'pages.score', 'pages.tags'])
    for (const schema of Object.values(one)) expect(schema).not.toHaveProperty('if')
  })

  it('states the choices of a choice with several values also where it declares no bound, and lets none in where it has no choice', async () => {
    const picks = (options: Record<string, unknown>) =>
      fieldBoundSchemas(types, {
        pages: { fieldOverrides: { picks: { type: 'choice', options: { multiple: true, ...options } } } },
      })['pages.picks']
    expect(picks({ choices })).toEqual({ type: ['array', 'null'], items: oneOfThem })
    for (const options of [{}, { choices: [] }]) {
      expect(
        JSON.stringify(picks(options)),
        'a not turns off the exemption of every marked choice at a restore',
      ).not.toContain('"not"')
      expect(picks(options)).toMatchObject({ items: { 'x-kestrel-choice': true } })
      const validator = await createValidator(
        { schemas: { 'pages.picks': picks(options) ?? {} }, maxDepth: 32, maxNodes: 20_000 },
        process.cwd(),
        silentLogger,
      )
      expect(
        [null, [], ['a'], 'a'].map((value) => validator.check('pages.picks', value).ok),
        JSON.stringify(options),
      ).toEqual([true, true, false, false])
      validator.close()
    }
  })

  it('states the choices of a choice with one value, in a text and in a json field, and leaves an enum to the content model', async () => {
    const one = (options: Record<string, unknown>) =>
      fieldBoundSchemas(types, {
        pages: {
          fieldOverrides: {
            title: { type: 'choice', options },
            picks: { type: 'choice', options },
            status: { options },
          },
        },
      })
    const schema = { type: ['string', 'null'], enum: ['a', 'b', null], 'x-kestrel-choice': true }
    expect(one({ choices })).toEqual({ 'pages.title': schema, 'pages.picks': schema, 'pages.score': unbounded })
    for (const options of [{ choices }, {}, { choices: [] }]) {
      const validator = await createValidator(
        { schemas: { 'pages.title': one(options)['pages.title'] ?? {} }, maxDepth: 32, maxNodes: 20_000 },
        process.cwd(),
        silentLogger,
      )
      expect(
        [null, 'a', 'gone', '', ['a']].map((value) => validator.check('pages.title', value).ok),
        JSON.stringify(options),
      ).toEqual([true, (options.choices ?? []).length > 0, false, false, false])
      validator.close()
    }
  })

  it('states the choices of a field of a declared type shown as a choice together with the schema of the type', async () => {
    const declared = { mood: { storage: 'text' as const, schema: { type: 'string', maxLength: 3 }, empty: '' } }
    const field = { pages: { kind: 'multi' as const, fields: { mood: { type: 'mood' } } } }
    const shown = (options: Record<string, unknown>) =>
      fieldBoundSchemas(field, { pages: { fieldOverrides: { mood: { type: 'choice', options } } } }, declared)[
        'pages.mood'
      ]
    const validator = await createValidator(
      {
        schemas: { 'pages.mood': shown({ choices: [{ value: 'sad' }, { value: 'content' }] }) ?? {} },
        maxDepth: 32,
        maxNodes: 20_000,
      },
      process.cwd(),
      silentLogger,
    )
    expect(['sad', 'content', 'mad'].map((value) => validator.check('pages.mood', value).ok)).toEqual([
      true,
      false,
      false,
    ])
    validator.close()
  })

  it('takes whole numbers only in a number field that declares neither integer: false nor decimals', () => {
    const score = (options: Record<string, unknown>) =>
      fieldBoundSchemas(types, { pages: { fieldOverrides: { score: { options } } } })
    expect(fieldBoundSchemas(types, undefined)).toEqual({ 'pages.score': unbounded })
    expect(score({ integer: true })).toEqual({ 'pages.score': unbounded })
    expect(score({ decimals: 0 })).toEqual({ 'pages.score': unbounded })
    expect(score({ integer: false })).toEqual({})
    expect(score({ integer: false, min: 0.5 })).toEqual({ 'pages.score': { type: ['number', 'null'], minimum: 0.5 } })
    expect(score({ decimals: 2, max: 9.95 })).toEqual({
      'pages.score': { type: ['number', 'null'], 'x-kestrel-decimals': 2, maximum: 9.95 },
    })
  })

  it('ignores a bound that is no whole or finite number, and a list limit below one', () => {
    const odd = {
      pages: {
        fieldOverrides: {
          title: { options: { maxLength: '8' } },
          score: { options: { min: Number.NaN, max: Infinity } },
          tags: { type: 'repeater', options: { max: 0, fields: {} } },
          gallery: { type: 'media', options: { multiple: true, max: 1.5 } },
        },
      },
    }
    expect(fieldBoundSchemas(types, odd)).toEqual({
      'pages.score': unbounded,
      'pages.tags': { type: ['array', 'null'], items: noRows },
      'pages.gallery': { type: ['array', 'null'], items: { type: 'string', 'x-kestrel-ref': 'media' } },
    })
  })

  it('states a list bound only for a multiple media or choice field', () => {
    const single = {
      pages: {
        fieldOverrides: {
          gallery: { type: 'media', options: { max: 6 } },
          picks: { type: 'choice', options: { max: 2, choices } },
        },
      },
    }
    expect(fieldBoundSchemas(types, single)).toEqual({
      'pages.score': unbounded,
      'pages.gallery': { type: ['string', 'null'], 'x-kestrel-ref': 'media' },
      'pages.picks': { type: ['string', 'null'], enum: ['a', 'b', null], 'x-kestrel-choice': true },
    })
  })

  it('states the file of a json field shown as a media field, with the types it accepts', () => {
    const shown = {
      pages: {
        fieldOverrides: {
          gallery: { type: 'media', options: { accept: 'image' } },
          title: { type: 'media', options: { accept: 'image' } },
        },
      },
    }
    expect(fieldBoundSchemas(types, shown)).toEqual({
      'pages.score': unbounded,
      'pages.gallery': { type: ['string', 'null'], 'x-kestrel-ref': 'media', 'x-kestrel-accept': ['image/*'] },
    })
  })

  it('leaves a field of a type the model declares itself to its own schema', () => {
    const declared = { pages: { kind: 'multi' as const, fields: { accent: { type: 'color' } } } }
    expect(
      fieldBoundSchemas(declared, { pages: { fieldOverrides: { accent: { options: { maxLength: 4 } } } } }),
    ).toEqual({})
  })

  it('takes nothing but a text for a field stored as rich text, whatever it is shown as, but leaves the body of a multi collection to its own schema', () => {
    const html = { type: ['string', 'null'], format: 'html' }
    const loose = {
      anyOf: [{ type: 'object', properties: { html: { type: 'string', format: 'html' } } }, { type: 'string' }],
    }
    const free = { maxLength: 80 }
    const declared: FieldTypes = {
      loose: { storage: 'json', schema: loose },
      free: { storage: 'richtext', schema: free },
    }
    const fields = {
      body: { type: 'richtext' },
      story: { type: 'richtext' },
      intro: { type: 'richtext' },
      free: { type: 'free' },
      short: { type: 'free' },
    }
    const fieldOverrides = {
      story: { type: 'text', options: { maxLength: 5 } },
      intro: { type: 'loose' },
      short: { type: 'loose' },
    }
    const intro = { ...html, allOf: [{ anyOf: [loose, { type: 'null' }] }] }
    const expected = (name: string) => ({
      [`${name}.story`]: { ...html, allOf: [{ maxLength: 5 }] },
      [`${name}.intro`]: intro,
      [`${name}.free`]: { ...free, type: 'string', format: 'html' },
      [`${name}.short`]: { ...intro, allOf: [...intro.allOf, { type: 'string', format: 'html', allOf: [free] }] },
    })
    const schemas = collectionFieldSchemas(
      { exhibits: { kind: 'multi', fields }, imprint: { kind: 'single', fields } },
      { exhibits: { fieldOverrides }, imprint: { fieldOverrides } },
      declared,
    )
    expect(schemas).toEqual({ ...expected('exhibits'), ...expected('imprint'), 'imprint.body': html })
  })

  it('takes the bound of a number or text field whose override keeps the type', () => {
    expect(
      fieldBoundSchemas(types, { pages: { fieldOverrides: { title: { type: 'text', options: { maxLength: 5 } } } } })[
        'pages.title'
      ],
    ).toEqual({ type: ['string', 'null'], maxLength: 5 })
  })

  it('judges a row of a collection field by the schema of a row in a block, for every kind of field and at any depth', () => {
    const fields = {
      heading: { type: 'text', required: true, options: { minLength: 2, maxLength: 5 } },
      size: { type: 'number', options: { min: 1, max: 3 } },
      price: { type: 'number', options: { decimals: 2 } },
      copy: { type: 'richtext' },
      address: { type: 'slug' },
      target: { type: 'link' },
      day: { type: 'datetime', options: { zoneField: 'zone' } },
      zone: { type: 'timeZone' },
      span: { type: 'dateRange', required: true },
      at: { type: 'time' },
      shown: { type: 'boolean' },
      tone: { type: 'choice', options: { choices: [{ value: 'a' }] } },
      tones: { type: 'choice', options: { multiple: true, min: 2, max: 3, choices: [{ value: 'a' }] } },
      picture: { type: 'media', options: { accept: 'image' } },
      files: { type: 'media', options: { multiple: true, min: 2, max: 3, accept: ['application/pdf'] } },
      topic: { type: 'relation', relation: { collection: 'topics' } },
      topics: { type: 'relation', options: { min: 2, max: 3 }, relation: { collection: 'topics', many: true } },
      raw: { type: 'json' },
      card: { type: 'card' },
      steps: {
        type: 'repeater',
        options: {
          min: 2,
          max: 3,
          fields: {
            icon: { type: 'media', required: true, condition: { field: 'kind', is: 'photo' } },
            kind: { type: 'text' },
          },
        },
      },
    }
    const declared = {
      card: {
        storage: 'json' as const,
        schema: { type: 'object', properties: { cover: { type: 'string', 'x-kestrel-ref': 'media' } } },
        empty: {},
      },
    }
    const list = { type: 'repeater', options: { min: 2, max: 4, fields } }
    const block = blockSchema(
      [
        boundaryCast<Parameters<typeof blockSchema>[0][number]>(
          { name: 'spec', fields: { rows: { ...list, required: false, unique: false } } },
          'json',
        ),
      ],
      declared,
    )
    const [inBlock] = boundaryCast<{
      $defs: {
        spec: { properties: { props: { properties: { rows: { anyOf: [Record<string, unknown>, unknown] } } } } }
      }
    }>(block, 'json').$defs.spec.properties.props.properties.rows.anyOf
    const inCollection = fieldBoundSchemas(types, { pages: { fieldOverrides: { tags: list } } }, declared)['pages.tags']
    expect(inCollection).toEqual({ ...inBlock, type: ['array', 'null'] })
    expect(inBlock.items).toMatchObject({
      additionalProperties: false,
      properties: {
        size: { anyOf: [{ type: 'integer', minimum: 1, maximum: 3 }, { type: 'null' }] },
        topics: { anyOf: [{ maxItems: 3, then: { minItems: 2 } }, { type: 'null' }] },
      },
    })
    for (const schema of [inBlock.items, inCollection?.items]) {
      expect(schema).toMatchObject({
        properties: {
          tone: { anyOf: [{ enum: ['a'], 'x-kestrel-choice': true }, { type: 'null' }] },
          tones: { anyOf: [{ items: { enum: ['a'], 'x-kestrel-choice': true } }, { type: 'null' }] },
        },
      })
    }
  })

  it('holds a declared field type in a row to its schema, and takes any value of a type nothing declares', () => {
    const card = {
      type: 'object',
      properties: { cover: { type: 'string', 'x-kestrel-ref': 'media' } },
      additionalProperties: false,
    }
    const color = { type: 'string', pattern: '^#' }
    const declared = {
      card: { storage: 'json' as const, schema: card, empty: {} },
      color: { storage: 'text' as const, schema: color, empty: '' },
    }
    const shown = {
      pages: {
        fieldOverrides: {
          tags: { type: 'repeater', options: { fields: { card: { type: 'card' }, tone: { type: 'color' } } } },
        },
      },
    }
    expect(fieldBoundSchemas(types, shown, declared)['pages.tags']).toEqual({
      type: ['array', 'null'],
      items: { ...noRows, properties: { card: orNull(card), tone: orNull(color) } },
    })
    expect(fieldBoundSchemas(types, shown)['pages.tags']).toEqual({
      type: ['array', 'null'],
      items: { ...noRows, properties: { card: {}, tone: {} } },
    })
  })

  it('refuses a declared type in a row whose schema refers to a part of itself, naming the field, the reference and the way out', () => {
    const shown = {
      pages: { fieldOverrides: { tags: { type: 'repeater', options: { fields: { card: { type: 'card' } } } } } },
    }
    const card = (schema: Record<string, unknown>) => ({
      card: { storage: 'json' as const, schema: { type: 'object', ...schema }, empty: {} },
    })
    const file = { type: 'string', 'x-kestrel-ref': 'media' }
    expect(() =>
      fieldBoundSchemas(types, shown, card({ properties: { cover: { $ref: '#/$defs/file' } }, $defs: { file } })),
    ).toThrow(
      'pages.tags, field "card": the rows of a collection field cannot hold the field type "card", because its schema refers to another part of itself ("$ref": "#/$defs/file"), which cannot be found from inside a row. Write that part in place of the "$ref" in shared/field-types.ts.',
    )
    expect(() =>
      fieldBoundSchemas(
        types,
        shown,
        card({ properties: { cover: { $ref: '#/$defs/plain' } }, $defs: { plain: { type: 'string' } } }),
      ),
    ).toThrow('("$ref": "#/$defs/plain")')
    expect(() =>
      fieldBoundSchemas(
        types,
        shown,
        card({ $id: 'card', properties: { cover: file, more: { items: { $ref: 'card' } } } }),
      ),
    ).toThrow('("$ref": "card")')
    expect(
      fieldBoundSchemas(types, shown, card({ properties: { $ref: file }, default: { $ref: 'none' } }))['pages.tags'],
    ).toBeDefined()
  })

  it('takes a declared type with an $id in more than one row field', () => {
    const card = {
      $id: 'card',
      type: 'object',
      properties: { cover: { $id: 'cover', type: 'string', 'x-kestrel-ref': 'media' }, $id: { type: 'string' } },
      default: { $id: 'kept' },
    }
    const shown = {
      pages: {
        fieldOverrides: {
          tags: { type: 'repeater', options: { fields: { first: { type: 'card' }, second: { type: 'card' } } } },
        },
      },
    }
    const held = {
      anyOf: [
        {
          type: 'object',
          properties: { cover: { type: 'string', 'x-kestrel-ref': 'media' }, $id: { type: 'string' } },
          default: { $id: 'kept' },
        },
        { type: 'null' },
      ],
    }
    expect(
      fieldBoundSchemas(types, shown, { card: { storage: 'json', schema: card, empty: {} } })['pages.tags'],
    ).toEqual({ type: ['array', 'null'], items: { ...noRows, properties: { first: held, second: held } } })
  })

  it("leaves an entry of a row's fields that is no field, and an accept that is no media type list, out", () => {
    const shown = {
      pages: {
        fieldOverrides: {
          tags: {
            type: 'repeater',
            options: { fields: { broken: null, text: 'text', picture: { type: 'media', options: { accept: [3] } } } },
          },
        },
      },
    }
    expect(fieldBoundSchemas(types, shown)['pages.tags']).toEqual({
      type: ['array', 'null'],
      items: {
        ...noRows,
        properties: { picture: { anyOf: [{ type: 'string', 'x-kestrel-ref': 'media' }, { type: 'null' }] } },
      },
    })
  })

  it('states the whole value of a declared type that holds HTML in a row, one stored as rich text included', () => {
    const remark = { type: 'object', properties: { html: { type: 'string', format: 'html' } } }
    const either = { anyOf: [{ type: 'string', format: 'html' }, { type: 'null' }] }
    const declared = {
      remark: { storage: 'json' as const, schema: { $id: 'remark', ...remark } },
      either: { storage: 'json' as const, schema: either },
      snippet: { storage: 'richtext' as const, schema: { type: 'string', maxLength: 9 } },
    }
    const fields = { remark: { type: 'remark' }, either: { type: 'either' }, snippet: { type: 'snippet' } }
    expect(
      fieldBoundSchemas(
        types,
        { pages: { fieldOverrides: { tags: { type: 'repeater', options: { fields } } } } },
        declared,
      )['pages.tags'],
    ).toEqual({
      type: ['array', 'null'],
      items: {
        ...noRows,
        properties: {
          remark: orNull(remark),
          either: orNull(either),
          snippet: orNull({ type: 'string', format: 'html', allOf: [{ type: 'string', maxLength: 9 }] }),
        },
      },
    })
  })

  it('states the HTML of a text or json field the admin shows as rich text or as a declared type that holds HTML', () => {
    const remark = { type: 'object', properties: { html: { type: 'string', format: 'html' } } }
    const declared = {
      remark: { storage: 'json' as const, schema: remark },
      color: { storage: 'text' as const, schema: { type: 'string' } },
    }
    const shown = {
      pages: { fieldOverrides: { title: { type: 'richtext', options: { maxLength: 5 } }, tags: { type: 'remark' } } },
    }
    expect(fieldBoundSchemas(types, shown, declared)).toEqual({
      'pages.title': { type: ['string', 'null'], format: 'html' },
      'pages.score': unbounded,
      'pages.tags': orNull(remark),
    })
    expect(fieldBoundSchemas(types, { pages: { fieldOverrides: { title: { type: 'color' } } } }, declared)).toEqual({
      'pages.score': unbounded,
    })
  })

  it('refuses to show a field as a declared type that holds HTML and refers to another part of itself', () => {
    const shown = { pages: { fieldOverrides: { tags: { type: 'card' }, title: { type: 'card' } } } }
    const card = (part: Record<string, unknown>) => ({
      card: {
        storage: 'json' as const,
        schema: { properties: { text: { $ref: '#/$defs/text' } }, $defs: { text: part } },
      },
    })
    expect(() => fieldBoundSchemas(types, shown, card({ type: 'string', format: 'html' }))).toThrow(
      'pages.title: a collection field cannot be shown as the field type "card", because its schema refers to another part of itself ("$ref": "#/$defs/text"), which cannot be found from inside the schema of the field. Write that part in place of the "$ref" in shared/field-types.ts, or give the field the type "card" in the content model.',
    )
    expect(fieldBoundSchemas(types, shown, card({ type: 'string' }))).toEqual({ 'pages.score': unbounded })
  })

  describe('a field of a declared type that the admin shows as another type', () => {
    const model = { notes: { kind: 'multi' as const, fields: { cell: { type: 'own' } } } }
    const shownAs = (
      override: Record<string, unknown>,
      schema: Record<string, unknown>,
      storage: 'json' | 'text' = 'json',
    ) => {
      const collectionsUi = { notes: { fieldOverrides: { cell: override } } }
      const fieldTypes = { own: { storage, schema } }
      return [
        fieldBoundSchemas(model, collectionsUi, fieldTypes)['notes.cell'],
        presetSchemas({ features: [], collections: model, collectionsUi: uiOf(collectionsUi) ?? {}, fieldTypes })[
          'notes.cell'
        ],
      ]
    }
    const rows = (type: string, options: Record<string, unknown> = {}) => ({
      type: 'repeater',
      options: { ...options, fields: { cell: { type } } },
    })
    const html = { type: 'string', format: 'html' }

    it('states what the server protects in that type together with its own schema', () => {
      const own = { $id: 'own', type: ['array', 'null'], maxItems: 2 }
      const inside = { type: ['array', 'null'], maxItems: 2 }
      const list = {
        type: ['array', 'null'],
        items: { ...noRows, properties: { cell: orNull(html) } },
        allOf: [inside],
      }
      expect(shownAs(rows('richtext'), own)).toEqual([list, list])
      const link = { ...orNull(linkValueSchema()), allOf: [inside] }
      expect(shownAs({ type: 'link' }, own)).toEqual([link, link])
      const text = { type: ['string', 'null'], format: 'html', allOf: [{ type: 'string' }] }
      expect(shownAs({ type: 'richtext' }, { type: 'string' }, 'text')).toEqual([text, text])
      const files = { type: ['array', 'null'], items: { type: 'string', 'x-kestrel-ref': 'media' }, allOf: [inside] }
      expect(shownAs({ type: 'media', options: { multiple: true } }, own)).toEqual([files, files])
    })

    it('leaves the field to its own schema where that type holds nothing to protect', () => {
      const own = { type: 'array', items: { type: 'object', properties: { cell: html } } }
      for (const override of [rows('text'), { type: 'json' }, { type: 'own' }, { options: { max: 2 } }])
        expect(shownAs(override, own)).toEqual([undefined, own])
    })

    it('states the bounds of the shown type together with its own schema', () => {
      const own = { type: ['array', 'null'] }
      const bounded = { ...own, allOf: [{ maxItems: 3 }] }
      expect(shownAs(rows('text', { max: 3 }), own)).toEqual([bounded, bounded])
      const referring = { $ref: '#/$defs/list', $defs: { list: { type: 'array' } } }
      const kept = { ...referring, allOf: bounded.allOf }
      expect(shownAs(rows('text', { max: 3 }), referring)).toEqual([kept, kept])
    })

    it('states the HTML its own schema marks as well, also at a place the shown type does not hold', () => {
      const own = { type: 'array', items: { type: 'object', properties: { cell: html } } }
      const list = { type: ['array', 'null'], items: { ...noRows, properties: { cell: orNull(html) } }, allOf: [own] }
      expect(shownAs(rows('richtext'), own)).toEqual([list, list])
      const links = {
        type: ['array', 'null'],
        items: { ...noRows, properties: { cell: orNull(linkValueSchema()) } },
        allOf: [own],
      }
      expect(shownAs(rows('link'), own)).toEqual([links, links])
    })

    it('stops the start for a schema that refers to another part of itself, naming the $ref', () => {
      const own = { $ref: '#/$defs/list', $defs: { list: { type: 'array' } } }
      expect(() => shownAs(rows('richtext'), own)).toThrow(
        'notes.cell: a field of the declared type "own" cannot be shown as another type, because its schema refers to another part of itself ("$ref": "#/$defs/list"), which cannot be found from inside the schema of the field. Write that part in place of the "$ref" in shared/field-types.ts, or give the field the type "json" in the content model.',
      )
      expect(shownAs(rows('text'), own)).toEqual([undefined, own])
    })
  })

  it('states the schema of a declared type that marks references for a json field shown as it', () => {
    const card = { $id: 'card', type: 'object', properties: { cover: { type: 'string', 'x-kestrel-ref': 'media' } } }
    const shown = { pages: { fieldOverrides: { tags: { type: 'card' }, title: { type: 'card' } } } }
    expect(fieldBoundSchemas(types, shown, { card: { storage: 'json', schema: card } })).toEqual({
      'pages.score': unbounded,
      'pages.tags': orNull({ type: 'object', properties: card.properties }),
    })
  })

  it('refuses to show a field as a declared type that has something to state and refers to another part of itself', () => {
    const shown = { pages: { fieldOverrides: { tags: { type: 'card' } } } }
    const card = (file: Record<string, unknown>) => ({
      card: { storage: 'json' as const, schema: { properties: { cover: { $ref: '#/$defs/file' } }, $defs: { file } } },
    })
    for (const file of [
      { type: 'string', 'x-kestrel-ref': 'media' },
      { type: 'string', format: 'html' },
    ]) {
      expect(() => fieldBoundSchemas(types, shown, card(file))).toThrow(
        'pages.tags: a collection field cannot be shown as the field type "card", because its schema refers to another part of itself ("$ref": "#/$defs/file"), which cannot be found from inside the schema of the field. Write that part in place of the "$ref" in shared/field-types.ts, or give the field the type "card" in the content model.',
      )
    }
    expect(fieldBoundSchemas(types, shown, card({ type: 'string' }))).toEqual({ 'pages.score': unbounded })
  })

  it('refuses a required row field whose condition the schema cannot state, naming the field and the row', () => {
    const row = {
      rows: {
        type: 'repeater',
        options: { fields: { price: { type: 'text', required: true, condition: { field: 'kind', op: { gt: 'm' } } } } },
      },
    }
    expect(() =>
      fieldBoundSchemas(types, { pages: { fieldOverrides: { tags: { type: 'repeater', options: { fields: row } } } } }),
    ).toThrow(
      'pages.tags, field "rows": the required field "price" cannot be checked by the server, because its condition compares "kind" with gt to a string, which JSON Schema cannot order. Use a condition the schema can state, or make the field optional.',
    )
  })

  it('refuses a zoneField in a row that names no field of the row', () => {
    const row = { day: { type: 'datetime', options: { zoneField: 'zone' } } }
    expect(() =>
      fieldBoundSchemas(types, { pages: { fieldOverrides: { tags: { type: 'repeater', options: { fields: row } } } } }),
    ).toThrow(
      'pages.tags: the field "day" takes its time zone from zoneField "zone", but the same row declares no field "zone"',
    )
  })

  it('states only the bounds of the navigation and the redirects, whose schema the layer ships', () => {
    const shipped = {
      settings: { kind: 'single' as const, fields: { navigation: { type: 'json' } } },
      redirects: { kind: 'single' as const, fields: { rules: { type: 'json' } } },
    }
    const rows = {
      type: 'repeater',
      options: { max: 3, fields: { page: { type: 'relation', required: true, relation: { collection: 'pages' } } } },
    }
    expect(
      fieldBoundSchemas(shipped, {
        settings: { fieldOverrides: { navigation: rows } },
        redirects: { fieldOverrides: { rules: rows } },
      }),
    ).toEqual({
      'settings.navigation': { type: ['array', 'null'], maxItems: 3 },
      'redirects.rules': { type: ['array', 'null'], maxItems: 3 },
    })
    const bounded = {
      type: 'repeater',
      options: {
        min: 2,
        fields: {
          label: { type: 'text', required: true, options: { maxLength: 30 } },
          link: { type: 'link' },
          children: {
            type: 'repeater',
            options: {
              max: 5,
              fields: {
                label: { type: 'text', options: { minLength: 2 } },
                weight: { type: 'number' },
                files: { type: 'media', options: { multiple: true, max: 2 } },
                pages: { type: 'relation', options: { max: 1 }, relation: { collection: 'pages', many: true } },
              },
            },
          },
        },
      },
    }
    expect(
      shippedFieldBounds({ ...shipped, ...types }, { ...ui, settings: { fieldOverrides: { navigation: bounded } } }),
    ).toEqual({
      'settings.navigation': {
        type: ['array', 'null'],
        if: { minItems: 1 },
        then: { minItems: 2 },
        items: {
          properties: {
            label: { maxLength: 30 },
            children: {
              maxItems: 5,
              items: {
                properties: {
                  label: { if: { minLength: 1 }, then: { minLength: 2 } },
                  weight: unbounded,
                  files: { maxItems: 2 },
                  pages: { maxItems: 1 },
                },
              },
            },
          },
        },
      },
    })
    expect(
      shippedFieldBounds(shipped, {
        settings: {
          fieldOverrides: {
            navigation: { type: 'repeater', options: { fields: { label: { type: 'text', required: true } } } },
          },
        },
      }),
    ).toEqual({})
  })

  describe('the search engine texts of a collection', () => {
    const withSeo = {
      pages: { kind: 'multi' as const, fields: { seo: { type: 'json', localized: true }, notes: { type: 'json' } } },
      settings: { kind: 'single' as const, fields: { seo: { type: 'json' } } },
    }

    it("takes a title and a description as a text or null, and every member of the project's own", async () => {
      const schemas = fieldBoundSchemas(withSeo)
      expect(Object.keys(schemas)).toEqual(['pages.seo', 'settings.seo'])
      const validator = await createValidator({ schemas, maxDepth: 32, maxNodes: 20_000 }, process.cwd(), silentLogger)
      try {
        const takes = (value: unknown): boolean => validator.check('pages.seo', value).ok
        expect(
          [
            null,
            {},
            { title: 'Harbour', description: null, noindex: true },
            { title: null, noindex: null },
            { title: '', canonical: '/harbour' },
          ].map(takes),
        ).toEqual([true, true, true, true, true])
        expect(['Harbour', [], { title: 7 }, { description: ['a'] }, { noindex: 'yes' }].map(takes)).toEqual([
          false,
          false,
          false,
          false,
          false,
        ])
      } finally {
        validator.close()
      }
    })

    it('leaves a field that is shown as something else, or is no json field, to that', () => {
      const list = { fieldOverrides: { seo: { type: 'repeater', options: { fields: {} } } } }
      expect(fieldBoundSchemas(withSeo, { pages: list })['pages.seo']).toMatchObject({ type: ['array', 'null'] })
      expect(fieldBoundSchemas({ pages: { kind: 'multi', fields: { seo: { type: 'text' } } } })).toEqual({})
    })
  })

  it('refuses a value below, above or between what each field takes, and spares the empty one', async () => {
    const lists = {
      pages: {
        fieldOverrides: {
          title: { options: { minLength: 2, maxLength: 4 } },
          score: { options: { decimals: 1, min: 1 } },
          tags: {
            type: 'repeater',
            options: {
              min: 2,
              fields: { note: { type: 'text', options: { minLength: 2 } }, size: { type: 'number' } },
            },
          },
          gallery: { type: 'media', options: { multiple: true, min: 2 } },
          picks: { type: 'choice', options: { multiple: true, min: 2, choices } },
        },
      },
    }
    const validator = await createValidator(
      { schemas: fieldBoundSchemas(types, lists), maxDepth: 32, maxNodes: 20_000 },
      process.cwd(),
      silentLogger,
    )
    const problems = (key: string, value: unknown): string[] => {
      const result = validator.check(key, value)
      return result.ok
        ? []
        : result.problems
            .filter((problem) => problem.message !== 'must be null')
            .map((problem) => `${problem.path} ${problem.message}`)
    }
    try {
      for (const [key, empty, below, exact] of [
        ['pages.title', '', 'a', 'ab'],
        ['pages.tags', [], [{}], [{}, {}]],
        ['pages.gallery', [], ['m1'], ['m1', 'm2']],
        ['pages.picks', [], ['a'], ['a', 'b']],
      ] as const) {
        expect([problems(key, null), problems(key, empty), problems(key, exact)], key).toEqual([[], [], []])
        expect(problems(key, below), key).toEqual([
          key === 'pages.title' ? '/ must NOT have fewer than 2 characters' : '/ must NOT have fewer than 2 items',
        ])
      }
      expect(problems('pages.score', 1.25)).toEqual(['/ must have at most 1 decimal place'])
      expect(problems('pages.score', 1.5)).toEqual([])
      expect(
        problems('pages.tags', [
          { note: '', size: null },
          { note: 'ab', size: 3 },
        ]),
      ).toEqual([])
      expect(problems('pages.tags', [{ note: 'a' }, { size: 1.5 }])).toEqual([
        '/0/note must NOT have fewer than 2 characters',
        '/1/size must be integer',
      ])
    } finally {
      validator.close()
    }
  })

  it('is part of the schemas the preset serves, next to the ones it derives otherwise', () => {
    const schemas = presetSchemas({ features: [], collections: types, collectionsUi: ui })
    const bounds = fieldBoundSchemas(types, ui)
    expect(schemas['pages.title']).toEqual(bounds['pages.title'])
    expect(schemas['pages.tags']).toEqual(bounds['pages.tags'])
    expect(schemas['pages.body']).toBeDefined()
  })
})

describe('referenceFields', () => {
  it('names each field that holds files or entries as the admin shows it, and none that holds other values', () => {
    const fields = { picture: { type: 'media' } }
    const model = {
      pages: {
        kind: 'multi' as const,
        fields: {
          title: { type: 'text' },
          sign: { type: 'text' },
          cover: { type: 'ref', to: 'media' },
          clip: { type: 'ref', to: 'media' },
          owner: { type: 'ref', to: 'people' },
          files: { type: 'json' },
          rows: { type: 'json' },
          raw: { type: 'json' },
          teaser: { type: 'card' },
          tone: { type: 'color' },
        },
      },
    }
    const shown = {
      pages: {
        fieldOverrides: {
          sign: { type: 'media' },
          clip: { options: { accept: 'any' } },
          files: { type: 'media', options: { multiple: true } },
          rows: { type: 'repeater', options: { fields } },
        },
      },
    }
    const declared = {
      card: { storage: 'json' as const, schema: { properties: { cover: { 'x-kestrel-ref': 'media' } } }, empty: {} },
      color: { storage: 'text' as const, schema: { type: 'string' }, empty: '' },
    }
    const plain = { required: false, unique: false }
    expect(referenceFields(model, shown, declared)).toEqual({
      'pages.sign': { stored: 'text', indexed: false, field: { ...plain, type: 'media' } },
      'pages.cover': {
        stored: 'ref',
        indexed: true,
        field: { ...plain, type: 'media', single: true, options: { accept: 'image' } },
      },
      'pages.clip': {
        stored: 'ref',
        indexed: true,
        field: { ...plain, type: 'media', single: true, options: { accept: 'any' } },
      },
      'pages.owner': {
        stored: 'ref',
        indexed: true,
        field: { ...plain, type: 'relation', single: true, relation: { collection: 'people', many: false } },
      },
      'pages.files': { stored: 'json', indexed: true, field: { ...plain, type: 'media', options: { multiple: true } } },
      'pages.rows': { stored: 'json', indexed: true, field: { ...plain, type: 'repeater', options: { fields } } },
      'pages.teaser': { stored: 'json', indexed: true, field: { ...plain, type: 'card' } },
    })
  })

  it('leaves the navigation and the redirects to the schemas the layer ships', () => {
    const rows = {
      type: 'repeater',
      options: { fields: { page: { type: 'relation', relation: { collection: 'pages' } } } },
    }
    expect(
      referenceFields(
        { settings: { kind: 'single', fields: { navigation: { type: 'json' } } } },
        { settings: { fieldOverrides: { navigation: rows } } },
      ),
    ).toEqual({})
  })
})

describe('referenceAccept', () => {
  it('derives image/* for a media ref without an accept, the list for a list and nothing for any or a single string other than image', () => {
    expect(referenceAccept(types, ui)).toEqual({ 'pages.cover': ['video/*', 'image/png'], 'pages.logo': ['image/*'] })
  })

  it('takes accept: image as image/*', () => {
    expect(
      referenceAccept(types, { pages: { fieldOverrides: { cover: { options: { accept: 'image' } } } } })['pages.cover'],
    ).toEqual(['image/*'])
  })

  it('names no field that is not a ref to media', () => {
    expect(Object.keys(referenceAccept(types, undefined)).sort()).toEqual([
      'pages.banner',
      'pages.clip',
      'pages.cover',
      'pages.logo',
    ])
  })

  it('is what the preset module list hands references-default, and the hand-written export gives the same list', () => {
    expect(presetReferenceAccept({ collections: types, collectionsUi: ui })).toEqual(referenceAccept(types, ui))
    expect(presetReferenceAccept({ collectionsUi: ui })).toEqual({})
  })
})

describe('the preset checks the bounds of the fields it derives', () => {
  const base = (modules: PresetOptions['modules'], extra: Partial<PresetOptions> = {}): PresetOptions => ({
    modules,
    features: [],
    unlimitedLogin: true,
    collections: {
      pages: {
        kind: 'multi',
        fields: {
          slug: { type: 'slug' },
          title: { type: 'text' },
          status: { type: 'enum', options: ['draft', 'finished', 'published'] },
          body: { type: 'json' },
        },
      },
    },
    collectionsUi: uiOf({ pages: { fieldOverrides: { title: { options: { maxLength: 8 } } } } }),
    ...extra,
  })
  const authz = { use: '@michaelthielemann/kestrel-authz-roles', config: { roles: { admin: ['*'] }, anonymous: [] } }
  const validate = (schemas: Record<string, unknown>) => ({
    use: '@michaelthielemann/kestrel-validate-jsonschema',
    config: { schemas },
  })

  it('runs validate.check for a bounded field in the pipelines that save the collection', () => {
    const { preset } = checkPreset(
      base([
        authz,
        validate({
          'pages.title': { type: ['string', 'null'], maxLength: 8 },
          'pages.body': 'x',
          'settings.navigation': 'y',
        }),
      ]),
    )
    const steps = (name: string): string[] =>
      preset.pipelines
        .find((pipeline) => pipeline.name === name)
        ?.steps.flatMap((step) => (typeof step === 'string' ? [step] : step.atomic)) ?? []
    expect(steps('createPage')).toContain('validate.check:pages.title')
    expect(steps('updatePage')).toContain('validate.check:pages.title')
  })

  it('runs the same check in the pipeline that restores a revision', () => {
    const { preset } = checkPreset(
      base(
        [
          authz,
          validate({ 'pages.title': { type: ['string', 'null'], maxLength: 8 } }),
          { use: '@michaelthielemann/kestrel-revisions-default', config: {} },
        ],
        { features: ['revisions'] },
      ),
    )
    const restore =
      preset.pipelines
        .find((pipeline) => pipeline.name === 'restorePageRevision')
        ?.steps.flatMap((step) => (typeof step === 'string' ? [step] : step.atomic)) ?? []
    expect(restore).toContain('validate.check:pages.title?origin=revision')
  })

  it('reports a validate-jsonschema entry that has no schema for the field', () => {
    const { problems } = checkPreset(base([authz, validate({ 'pages.body': 'x' })]))
    expect(problems.map((problem) => problem.code)).toContain('preset/field-bounds-schema')
    expect(problems.find((problem) => problem.code === 'preset/field-bounds-schema')?.message).toContain(
      '"pages.title"',
    )
  })

  it('warns about an inline schema that is not the derived one, and accepts the derived one', () => {
    const other = checkPreset(base([authz, validate({ 'pages.title': { type: 'string' } })]))
    expect(other.warnings.map((warning) => warning.code)).toContain('preset/field-bounds-schema')
    expect(other.problems.map((problem) => problem.code)).not.toContain('preset/field-bounds-schema')
    const same = checkPreset(base([authz, validate({ 'pages.title': { type: ['string', 'null'], maxLength: 8 } })]))
    expect([...same.problems, ...same.warnings].map((entry) => entry.code)).not.toContain('preset/field-bounds-schema')
  })

  it("checks the search engine texts in every save, and takes a schema of the project's own for them", () => {
    const seo = {
      collections: {
        pages: {
          kind: 'multi' as const,
          fields: {
            slug: { type: 'slug' },
            title: { type: 'text' },
            status: { type: 'enum', options: ['draft', 'finished', 'published'] },
            seo: { type: 'json' },
          },
        },
      },
    }
    const { preset } = checkPreset(base([authz, validate({ 'pages.seo': {} })], seo))
    const steps = (name: string): string[] =>
      preset.pipelines
        .find((pipeline) => pipeline.name === name)
        ?.steps.flatMap((step) => (typeof step === 'string' ? [step] : step.atomic)) ?? []
    expect(steps('createPage')).toContain('validate.check:pages.seo')
    expect(steps('updatePage')).toContain('validate.check:pages.seo')

    const found = (schemas: Record<string, unknown>) => {
      const { problems, warnings } = checkPreset(
        base([authz, validate({ 'pages.title': { type: ['string', 'null'], maxLength: 8 }, ...schemas })], seo),
      )
      return [problems, warnings].map((entries) =>
        entries.filter((entry) => entry.code === 'preset/field-bounds-schema').map((entry) => entry.message),
      )
    }
    expect(found({ 'pages.seo': { type: 'object', required: ['title'] } })).toEqual([[], []])
    expect(found({})).toEqual([[expect.stringContaining('"pages.seo"')], []])
  })

  it('asks for the navigation schema where the site declares a bound for it, and is silent about an inline one the server adds the bound to', () => {
    const settings = {
      collections: { settings: { kind: 'single' as const, fields: { navigation: { type: 'json' } } } },
      collectionsUi: uiOf({
        settings: { fieldOverrides: { navigation: { type: 'repeater', options: { max: 3, fields: {} } } } },
      }),
    }
    const codes = (schemas: Record<string, unknown>) => {
      const { problems, warnings } = checkPreset(base([authz, validate(schemas)], settings))
      return [problems, warnings].map(
        (entries) => entries.filter((entry) => entry.code === 'preset/field-bounds-schema').length,
      )
    }
    expect(codes({})).toEqual([1, 0])
    expect(codes({ 'settings.navigation': { type: 'array', items: {} } })).toEqual([0, 0])
  })

  it('warns about a schema file that is not the derived schema, and accepts one that is and one that cannot be read', () => {
    const root = tempDir('kestrel-web-bounds-')
    const codesWith = (file: string): string[] => {
      const { problems, warnings } = checkPreset(base([authz, validate({ 'pages.title': file })]))
      return [...problems, ...warnings].map(({ code }) => code).filter((code) => code === 'preset/field-bounds-schema')
    }
    try {
      vi.stubEnv('KESTREL_APP_ROOT', root)
      writeFileSync(join(root, 'older.json'), JSON.stringify({ type: 'string' }))
      writeFileSync(join(root, 'derived.json'), JSON.stringify({ type: ['string', 'null'], maxLength: 8 }))
      expect(codesWith('older.json')).toEqual(['preset/field-bounds-schema'])
      expect(codesWith(join(root, 'older.json'))).toEqual(['preset/field-bounds-schema'])
      expect(codesWith('derived.json')).toEqual([])
      writeFileSync(
        join(root, 'named.json'),
        JSON.stringify({
          $schema: 'https://json-schema.org/draft/2020-12/schema',
          $id: 'pages.title',
          type: ['string', 'null'],
          maxLength: 8,
        }),
      )
      expect(codesWith('named.json')).toEqual([])
      expect(codesWith('none.json')).toEqual([])
    } finally {
      vi.unstubAllEnvs()
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('compares the schema of a declared field type as well, and accepts the one of shared/field-types.ts', () => {
    const notes = { kind: 'multi' as const, fields: { remark: { type: 'remark' }, motto: { type: 'motto' } } }
    const remark = { $id: 'remark', type: 'object', properties: { html: { type: 'string', format: 'html' } } }
    const motto = { type: 'string', maxLength: 80 }
    const fieldTypes: FieldTypes = {
      remark: { storage: 'json', schema: remark },
      motto: { storage: 'richtext', schema: motto },
    }
    const different = (schemas: Record<string, unknown>) =>
      fieldBoundSchemaMismatches([validate(schemas)], { notes }, undefined, fieldTypes)
    const html = { ...motto, format: 'html' }
    expect(different({ 'notes.remark': remark, 'notes.motto': html })).toEqual({ missing: [], different: [] })
    expect(
      different({ 'notes.remark': { type: 'object', properties: { html: { type: 'string' } } }, 'notes.motto': html }),
    ).toEqual({ missing: [], different: ['notes.remark'] })
    expect(different({ 'notes.remark': remark, 'notes.motto': motto })).toEqual({
      missing: [],
      different: ['notes.motto'],
    })
  })

  it('does not compare the schema files the preset names itself', () => {
    const rows = { type: 'repeater', options: { max: 4, fields: { text: { type: 'richtext' } } } }
    const posts = { kind: 'multi' as const, fields: { title: { type: 'text' }, body: { type: 'json' } } }
    const settings = { kind: 'single' as const, fields: { navigation: { type: 'json' } } }
    const options = base([], {
      collections: { posts, settings },
      collectionsUi: uiOf({
        posts: { fieldOverrides: { body: rows } },
        settings: { fieldOverrides: { navigation: rows } },
      }),
    })
    const modules = [
      authz,
      validate(
        presetSchemas({
          features: [],
          collections: { posts, settings },
          ...(options.collectionsUi === undefined ? {} : { collectionsUi: options.collectionsUi }),
        }),
      ),
    ]
    expect(fieldBoundSchemaMismatches(modules, { posts, settings }, options.collectionsUi)).toEqual({
      missing: [],
      different: [],
    })
  })

  it('warns about a references-default entry that lists other media types than the preset derives', () => {
    const withMedia = base(
      [
        authz,
        validate({}),
        {
          use: '@michaelthielemann/kestrel-references-default',
          config: { targets: { pages: { content: 'pages' }, media: { media: true } }, reportVerb: 'manage' },
        },
      ],
      {
        features: ['references'],
        collections: {
          pages: {
            kind: 'multi',
            fields: {
              slug: { type: 'slug' },
              title: { type: 'text' },
              status: { type: 'enum', options: ['draft', 'finished', 'published'] },
              body: { type: 'json' },
              cover: { type: 'ref', to: 'media' },
            },
          },
        },
        collectionsUi: uiOf({ pages: {} }),
      },
    )
    expect(checkPreset(withMedia).warnings.map((warning) => warning.code)).toContain('preset/references-needs-accept')
    const listed = {
      ...withMedia,
      modules: withMedia.modules.map((entry) =>
        entry.use.endsWith('references-default')
          ? {
              ...entry,
              config: {
                targets: { pages: { content: 'pages' }, media: { media: true } },
                reportVerb: 'manage',
                accept: { 'pages.cover': ['image/*'] },
              },
            }
          : entry,
      ),
    }
    expect(checkPreset(listed).warnings.map((warning) => warning.code)).not.toContain('preset/references-needs-accept')
  })
})
