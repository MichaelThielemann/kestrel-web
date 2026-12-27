import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { describe, expect, it } from 'vitest'
import { serializeCollections } from '../collections-ui/serialize'
import { customFieldTypes, defineFieldTypes, resolveStorageTypes } from '../field-types'
import type { FieldTypesModel } from '../field-types'
import { clearHostWarnings, collectedHostWarnings } from '../config/host-warnings'
import { checkPreset, definePreset } from './index'
import type { PresetOptions } from './index'

const modules = [
  { use: '@michaelthielemann/kestrel-authn-multi' },
  { use: '@michaelthielemann/kestrel-authz-roles' },
  { use: '@michaelthielemann/kestrel-content-default' },
  { use: '@michaelthielemann/kestrel-validate-jsonschema', config: { schemas: {} } },
  { use: '@michaelthielemann/kestrel-media-default' },
  { use: '@michaelthielemann/kestrel-events-inmemory' },
  { use: '@michaelthielemann/kestrel-ratelimit-memory' },
  { use: '@michaelthielemann/kestrel-events-direct' },
]

const fieldTypes = defineFieldTypes({
  author: { storage: 'ref', schema: { type: 'string' } },
  cover: { storage: 'ref', schema: { type: 'string' } },
  swatch: { storage: 'json', schema: { type: 'object' } },
  speakerRef: { storage: 'ref', schema: { type: 'string' } },
})

const collections: Record<string, FieldTypesModel> = {
  speakers: { kind: 'multi', fields: { name: { type: 'text' } } },
  talks: {
    kind: 'multi',
    fields: {
      speaker: { type: 'ref', to: 'speakers' },
      poster: { type: 'ref', to: 'media' },
      extra: { type: 'json' },
      note: { type: 'text' },
      writer: { type: 'author', to: 'speakers' },
      art: { type: 'cover', to: 'media' },
      tint: { type: 'swatch' },
      raw: 'json',
      link: 'speakerRef',
      open: { type: 'ref' },
    },
  },
}

function options(fieldOverrides: Record<string, unknown>): PresetOptions {
  return boundaryCast<PresetOptions>(
    {
      modules,
      features: [],
      unlimitedLogin: true,
      collections,
      fieldTypes,
      collectionsUi: { talks: { label: { singular: 'Talk', plural: 'Talks' }, fieldOverrides } },
    },
    'json',
  )
}

function relationProblems(fieldOverrides: Record<string, unknown>) {
  return checkPreset(options(fieldOverrides)).problems.filter((problem) => problem.code.startsWith('preset/relation-'))
}

describe('relation settings of a collection field override', () => {
  it('refuses a relation with many, which the content model cannot store', () => {
    const found = relationProblems({ speaker: { relation: { many: true } } })
    expect(found).toEqual([
      {
        code: 'preset/relation-many',
        message:
          'preset: collectionsUi "talks" field "speaker" sets relation.many, but a collection field stores one id',
        hint: 'remove many; keep a list in a block prop or a repeater row',
      },
    ])
    expect(() => definePreset(options({ speaker: { relation: { many: true } } }))).toThrow(
      `${found[0]?.message}\n  hint: ${found[0]?.hint}`,
    )
  })

  it.each([
    ['extra', 'json'],
    ['note', 'text'],
    ['poster', 'ref to media'],
    ['art', 'ref to media'],
    ['tint', 'json'],
    ['raw', 'json'],
  ])('refuses the field %s (%s) shown as a relation, which would have no target', (field, stored) => {
    const override = { [field]: { type: 'relation', relation: { collection: 'speakers', many: true } } }
    expect(relationProblems(override)).toEqual([
      {
        code: 'preset/relation-without-reference',
        message: `preset: collectionsUi "talks" field "${field}" is shown as "relation", but the model stores it as ${stored}, so the relation has no target collection`,
        hint: 'declare the field as a ref to the target collection, or remove type and relation from the override',
      },
    ])
    expect(() => definePreset(options(override))).toThrow(`field "${field}" is shown as "relation"`)
  })

  it.each([
    ['a ref with a label field', { speaker: { relation: { labelField: 'name' } } }],
    ['a ref with many false', { speaker: { relation: { many: false } } }],
    ['a ref shown as a relation', { speaker: { type: 'relation' } }],
    ['a custom type stored as ref shown as a relation', { writer: { type: 'relation' } }],
    [
      'a relation with many in a repeater row',
      {
        extra: {
          type: 'repeater',
          options: { fields: { speakers: { type: 'relation', relation: { collection: 'speakers', many: true } } } },
        },
      },
    ],
  ])('accepts %s', (_, fieldOverrides) => {
    expect(relationProblems(fieldOverrides)).toEqual([])
  })

  it('refuses many on a custom type stored as ref', () => {
    expect(relationProblems({ writer: { relation: { many: true } } }).map((problem) => problem.code)).toEqual([
      'preset/relation-many',
    ])
  })

  it.each([
    ['link', 'speakerRef'],
    ['open', 'ref'],
  ])('refuses the field %s (%s without to) shown as a relation', (field) => {
    const override = { [field]: { type: 'relation', relation: { collection: 'speakers' } } }
    expect(relationProblems(override)).toEqual([
      {
        code: 'preset/relation-without-target',
        message: `preset: collectionsUi "talks" field "${field}" is shown as "relation", but the model stores it as a ref without "to", so the relation has no target collection`,
        hint: 'set "to" on the model field to the target collection, or remove type and relation from the override',
      },
    ])
    expect(() => definePreset(options(override))).toThrow(`field "${field}" is shown as "relation"`)
  })

  it.each([
    ['extra', 'json'],
    ['tint', 'json'],
    ['raw', 'json'],
    ['poster', 'ref to media'],
    ['link', 'a ref without "to"'],
  ])('starts with relation settings on the field %s (%s), which never gets them, and warns', (field, stored) => {
    clearHostWarnings()
    const override = { [field]: { relation: { collection: 'speakers', many: true } } }
    const warning = {
      code: 'preset/relation-settings-unused',
      message: `preset: collectionsUi "talks" field "${field}" sets relation, but the model stores it as ${stored}, so these settings have no effect`,
      hint: 'remove relation from the override',
    }
    const { problems, warnings } = checkPreset(options(override))
    expect(problems.filter((problem) => problem.code.startsWith('preset/relation-'))).toEqual([])
    expect(warnings.filter((entry) => entry.code.startsWith('preset/relation-'))).toEqual([warning])
    definePreset(options(override))
    expect(collectedHostWarnings()).toContainEqual({
      check: warning.code,
      message: warning.message,
      hint: warning.hint,
    })
    const ui = {
      talks: {
        label: { singular: 'Talk', plural: 'Talks' },
        fieldOverrides: boundaryCast<Record<string, object>>(override, 'json'),
      },
    }
    const stripped = boundaryCast<Parameters<typeof serializeCollections>[0]>(
      resolveStorageTypes(collections, fieldTypes, 'test'),
      'json',
    )
    const talksOnly = boundaryCast<typeof stripped>(
      { ...stripped, talks: { kind: 'multi', fields: { [field]: stripped.talks?.fields[field] } } },
      'json',
    )
    const talks = serializeCollections(talksOnly, ui, {}, customFieldTypes(collections, fieldTypes)).find(
      (collection) => collection.name === 'talks',
    )
    expect(talks?.fields[field]).toBeDefined()
    expect(talks?.fields[field]?.relation).toBeUndefined()
    clearHostWarnings()
  })
})
