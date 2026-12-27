import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { createValidator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { blockSchema } from './block-schema'
import {
  BUILTIN_FIELD_TYPE_NAMES,
  BUILTIN_FIELD_TYPES,
  collectionZoneFieldProblems,
  customFieldTypes,
  defineFieldTypes,
  fieldTypeSchemas,
  resolveStorageTypes,
  siteZoneBlockFields,
  siteZoneCollectionFields,
  stampBlockFieldTypes,
  zoneFieldProblems,
} from './field-types'
import type { FieldTypes } from './field-types'
import type { SerializedBlock } from './app/types/kestrel'

const color: FieldTypes = {
  color: { storage: 'text', schema: { type: 'string', pattern: '^#[0-9a-f]{6}$' }, empty: '#000000' },
}

const model = {
  pages: {
    kind: 'multi' as const,
    fields: { title: { type: 'text' }, accent: { type: 'color', localized: true }, body: 'json' },
  },
  settings: { kind: 'single' as const, fields: { brand: { type: 'color' } } },
}

describe('defineFieldTypes', () => {
  it('returns the map it was given', () => {
    expect(defineFieldTypes(color)).toBe(color)
  })

  it.each(['Color', 'my-color', '1color', 'my_color'])('rejects the name %s', (name) => {
    expect(() => defineFieldTypes({ [name]: { storage: 'text', schema: {} } })).toThrow(
      `field-types: "${name}" must match`,
    )
  })

  it.each(['text', 'json', 'ref', 'choice', 'datetime', 'dateRange', 'repeater'])(
    'rejects the built-in name %s',
    (name) => {
      expect(() => defineFieldTypes({ [name]: { storage: 'text', schema: {} } })).toThrow(
        `field-types: "${name}" is a built-in field type`,
      )
    },
  )

  it('rejects a storage type content-default does not have', () => {
    const declared = boundaryCast<FieldTypes>({ color: { storage: 'datetime', schema: {} } }, 'json')
    expect(() => defineFieldTypes(declared)).toThrow('field-types: "color" has storage "datetime"')
  })

  it('rejects a schema that is not an object', () => {
    const declared = boundaryCast<FieldTypes>({ color: { storage: 'text', schema: [] } }, 'json')
    expect(() => defineFieldTypes(declared)).toThrow('field-types: "color" needs a JSON-schema fragment object')
  })
})

describe('customFieldTypes', () => {
  it('names every collection field of a declared type, including the localized one', () => {
    expect(customFieldTypes(model, color)).toEqual({ pages: { accent: 'color' }, settings: { brand: 'color' } })
  })

  it('is empty without declared types', () => {
    expect(customFieldTypes(model, {})).toEqual({})
  })
})

describe('resolveStorageTypes', () => {
  it('replaces the declared type by its storage type and keeps the other keys', () => {
    const resolved = resolveStorageTypes(model, color, 'presetModuleConfig')
    expect(resolved.pages?.fields.accent).toEqual({ type: 'text', localized: true })
    expect(resolved.pages?.fields.title).toEqual({ type: 'text' })
    expect(resolved.pages?.fields.body).toBe('json')
  })

  it('throws naming collection and field for a type nobody declared', () => {
    expect(() => resolveStorageTypes(model, {}, 'presetModuleConfig')).toThrow(
      'presetModuleConfig: collection field "pages.accent" has unknown field type "color"',
    )
  })
})

describe('fieldTypeSchemas', () => {
  it('emits one inline fragment per collection field of a declared type', () => {
    expect(fieldTypeSchemas(model, color)).toEqual({
      'pages.accent': { type: 'string', pattern: '^#[0-9a-f]{6}$' },
      'settings.brand': { type: 'string', pattern: '^#[0-9a-f]{6}$' },
    })
  })
})

describe('stampBlockFieldTypes', () => {
  const blocks: SerializedBlock[] = [
    {
      name: 'hero',
      fields: {
        heading: { type: 'text', required: true, unique: false },
        accent: { type: 'color', required: false, unique: false },
        rows: {
          type: 'repeater',
          required: false,
          unique: false,
          options: { fields: { tint: { type: 'color', required: false, unique: false } } },
        },
      },
    },
  ]

  it("records the storage type's admin component for a declared type, nested rows included", () => {
    const [block] = stampBlockFieldTypes(blocks, color)
    expect(block?.fields.accent?.storageType).toBe('text')
    expect(block?.fields.heading?.storageType).toBeUndefined()
    const nested = block?.fields.rows?.options?.fields
    expect(nested).toEqual({ tint: { type: 'color', required: false, unique: false, storageType: 'text' } })
  })
})

describe('fields that read and write in the site time zone', () => {
  const field = (type: string, options?: Record<string, unknown>) => ({
    type,
    required: false,
    unique: false,
    ...(options === undefined ? {} : { options }),
  })
  const day: FieldTypes = { day: { storage: 'date', schema: { type: 'number' }, empty: null } }

  it('names the date fields of a collection, a declared type stored as a date among them, but no range of times', () => {
    const types = {
      events: {
        kind: 'multi' as const,
        fields: {
          title: 'text',
          starts: 'date',
          day: 'day',
          period: 'dateRange',
          days: 'dateRange',
          hours: 'dateRange',
          rows: 'json',
          notes: 'json',
        },
      },
    }
    const collectionsUi = {
      events: {
        fieldOverrides: {
          days: { options: { mode: 'date' } },
          hours: { options: { mode: 'time' } },
          rows: { type: 'repeater', options: { fields: { at: field('datetime') } } },
          notes: { type: 'repeater', options: { fields: { opens: field('dateRange', { mode: 'time' }) } } },
        },
      },
    }
    expect(siteZoneCollectionFields(types, day, collectionsUi)).toEqual([
      'events.starts',
      'events.day',
      'events.period',
      'events.days',
      'events.rows',
    ])
  })

  it('names the date fields of a block, of any precision and inside rows, but no range of times', () => {
    const blocks: SerializedBlock[] = [
      {
        name: 'event',
        label: 'Event',
        fields: {
          heading: field('text'),
          at: field('datetime', { precision: 'datetime' }),
          day: field('day'),
          period: field('dateRange'),
          hours: field('dateRange', { mode: 'time' }),
          rows: field('repeater', { fields: { on: field('datetime', { precision: 'date' }) } }),
        },
      },
      { name: 'hero', label: 'Hero', fields: { heading: field('text') } },
    ]
    expect(siteZoneBlockFields(stampBlockFieldTypes(blocks, day))).toEqual([
      'event.at',
      'event.day',
      'event.period',
      'event.rows',
    ])
  })
})

describe('blockSchema with declared field types', () => {
  const blocks: SerializedBlock[] = [
    { name: 'hero', fields: { accent: { type: 'color', required: false, unique: false } } },
    { name: 'badge', fields: { accent: { type: 'color', required: true, unique: false } } },
  ]

  it('uses the declared fragment instead of the open default branch', () => {
    const schema = blockSchema(blocks, color)
    const defs = boundaryCast<Record<string, { properties: { props: { properties: Record<string, unknown> } } }>>(
      schema.$defs,
      'json',
    )
    expect(defs.hero?.properties.props.properties.accent).toEqual({
      anyOf: [{ type: 'string', pattern: '^#[0-9a-f]{6}$' }, { type: 'null' }],
    })
    expect(defs.badge?.properties.props.properties.accent).toEqual(defs.hero?.properties.props.properties.accent)
  })

  it('stays open when the type is not declared', () => {
    const schema = blockSchema(blocks)
    const defs = boundaryCast<Record<string, { properties: { props: { properties: Record<string, unknown> } } }>>(
      schema.$defs,
      'json',
    )
    expect(defs.hero?.properties.props.properties.accent).toEqual({})
  })
})

describe('the built-in dateRange type', () => {
  it('is the one built-in type, with a definition, and defineFieldTypes() refuses its name', () => {
    expect([...BUILTIN_FIELD_TYPE_NAMES]).toEqual(Object.keys(BUILTIN_FIELD_TYPES))
    for (const name of BUILTIN_FIELD_TYPE_NAMES)
      expect(() => defineFieldTypes({ [name]: { storage: 'json', schema: {} } })).toThrow('is a built-in field type')
  })

  const events = {
    events: {
      kind: 'multi' as const,
      fields: { title: { type: 'text' }, period: { type: 'dateRange' }, run: { type: 'dateRange', required: true } },
    },
  }

  it('is stored as json without a declaration and keeps its name for the admin', () => {
    const resolved = resolveStorageTypes(events, {}, 'presetModuleConfig')
    expect(resolved.events?.fields.period).toEqual({ type: 'json' })
    expect(resolved.events?.fields.run).toEqual({ type: 'json', required: true })
    expect(customFieldTypes(events, {})).toEqual({ events: { period: 'dateRange', run: 'dateRange' } })
  })

  async function check(target: string, value: unknown): Promise<boolean> {
    const validator = await createValidator(
      { schemas: fieldTypeSchemas(events, {}), maxDepth: 8, maxNodes: 100 },
      process.cwd(),
      silentLogger,
    )
    try {
      return validator.check(target, value).ok && validator.gaps(target, value, 0).total === 0
    } finally {
      validator.close()
    }
  }

  it('accepts open ends on an optional field and refuses another shape', async () => {
    expect(await check('events.period', { from: 1_000, to: null })).toBe(true)
    expect(await check('events.period', { from: null, to: null })).toBe(true)
    expect(await check('events.period', { from: 1_000 })).toBe(false)
    expect(await check('events.period', { from: '2026-11-24', to: null })).toBe(false)
    expect(await check('events.period', { from: 1_000, to: 2_000, label: 'x' })).toBe(false)
  })

  it('asks a required field for both ends', async () => {
    expect(await check('events.run', { from: 1_000, to: 2_000 })).toBe(true)
    expect(await check('events.run', { from: 1_000, to: null })).toBe(false)
    expect(await check('events.run', { from: null, to: null })).toBe(false)
  })

  it("takes times of day in mode time, from the field's override in collectionsUi", async () => {
    const ui = { events: { fieldOverrides: { period: { options: { mode: 'time' } } } } }
    const validator = await createValidator(
      { schemas: fieldTypeSchemas(events, {}, ui), maxDepth: 8, maxNodes: 100 },
      process.cwd(),
      silentLogger,
    )
    try {
      expect(validator.check('events.period', { from: '09:00', to: '17:30' }).ok).toBe(true)
      expect(validator.check('events.period', { from: '09:00', to: null }).ok).toBe(true)
      expect(validator.check('events.period', { from: '9:00', to: null }).ok).toBe(false)
      expect(validator.check('events.period', { from: '24:00', to: null }).ok).toBe(false)
      expect(validator.check('events.period', { from: 1_000, to: null }).ok).toBe(false)
      expect(validator.check('events.run', { from: 1_000, to: 2_000 }).ok).toBe(true)
    } finally {
      validator.close()
    }
  })

  it('gives a block prop in mode time the schema of times of day', () => {
    const blocks: SerializedBlock[] = [
      {
        name: 'hours',
        fields: { open: { type: 'dateRange', required: true, unique: false, options: { mode: 'time' } } },
      },
    ]
    const props = boundaryCast<{ properties: Record<string, unknown> }>(
      boundaryCast<{ $defs: Record<string, { properties: { props: unknown } }> }>(blockSchema(blocks), 'json').$defs
        .hours?.properties.props,
      'json',
    )
    expect(props.properties.open).toEqual({
      anyOf: [
        fieldTypeSchemas(
          { x: { kind: 'multi', fields: { open: { type: 'dateRange', required: true } } } },
          {},
          { x: { fieldOverrides: { open: { options: { mode: 'time' } } } } },
        )['x.open'],
        { type: 'null' },
      ],
    })
  })

  it('asks a required block prop with a condition for both ends only while its condition shows it', async () => {
    const blocks: SerializedBlock[] = [
      {
        name: 'event',
        fields: {
          dated: { type: 'boolean', required: false, unique: false },
          period: { type: 'dateRange', required: true, unique: false, condition: { field: 'dated', op: { eq: true } } },
        },
      },
    ]
    const props = boundaryCast<Record<string, unknown>>(
      boundaryCast<{ $defs: Record<string, { properties: { props: unknown } }> }>(blockSchema(blocks), 'json').$defs
        .event?.properties.props,
      'json',
    )
    const validator = await createValidator(
      { schemas: { 'event.props': props }, maxDepth: 8, maxNodes: 100 },
      process.cwd(),
      silentLogger,
    )
    const stands = (value: unknown): boolean =>
      validator.check('event.props', value).ok && validator.gaps('event.props', value, 0).total === 0
    try {
      expect(stands({ dated: true, period: { from: 1_000, to: 2_000 } })).toBe(true)
      expect(stands({ dated: true, period: { from: null, to: null } })).toBe(false)
      expect(stands({ dated: true, period: { from: 1_000, to: null } })).toBe(false)
      expect(stands({ dated: true })).toBe(false)
      expect(stands({ dated: false, period: { from: null, to: null } })).toBe(true)
      expect(stands({ dated: false })).toBe(true)
    } finally {
      validator.close()
    }
  })

  it('validates a block prop with the same shape', () => {
    const blocks: SerializedBlock[] = [
      {
        name: 'event',
        fields: {
          period: { type: 'dateRange', required: false, unique: false },
          run: { type: 'dateRange', required: true, unique: false },
        },
      },
    ]
    const props = boundaryCast<{ properties: Record<string, unknown> }>(
      boundaryCast<{ $defs: Record<string, { properties: { props: unknown } }> }>(blockSchema(blocks), 'json').$defs
        .event?.properties.props,
      'json',
    )
    expect(props.properties.period).toEqual({
      anyOf: [fieldTypeSchemas(events, {})['events.period'], { type: 'null' }],
    })
    expect(props.properties.run).toEqual({ anyOf: [fieldTypeSchemas(events, {})['events.run'], { type: 'null' }] })
  })
})

describe('the built-in time and timeZone types', () => {
  const model = {
    events: {
      kind: 'multi' as const,
      fields: {
        title: { type: 'text' },
        opens: { type: 'time' },
        closes: { type: 'time', required: true },
        zone: { type: 'timeZone' },
      },
    },
  }

  it('are stored as text and keep their names for the admin', () => {
    const resolved = resolveStorageTypes(model, {}, 'presetModuleConfig')
    expect(resolved.events?.fields.opens).toEqual({ type: 'text' })
    expect(resolved.events?.fields.closes).toEqual({ type: 'text', required: true })
    expect(resolved.events?.fields.zone).toEqual({ type: 'text' })
    expect(customFieldTypes(model, {})).toEqual({ events: { opens: 'time', closes: 'time', zone: 'timeZone' } })
    expect(BUILTIN_FIELD_TYPES.time).toMatchObject({ storage: 'text', empty: null })
    expect(BUILTIN_FIELD_TYPES.timeZone).toMatchObject({ storage: 'text', empty: null })
  })

  async function check(target: string, value: unknown): Promise<boolean> {
    const validator = await createValidator(
      { schemas: fieldTypeSchemas(model, {}), maxDepth: 8, maxNodes: 100 },
      process.cwd(),
      silentLogger,
    )
    try {
      return validator.check(target, value).ok
    } finally {
      validator.close()
    }
  }

  it.each(['00:00', '09:30', '23:59', null])('accepts the time %j', async (value) => {
    expect(await check('events.opens', value)).toBe(true)
  })

  it.each(['24:00', '9:00', '09:60', '09:30:00', '0930', ' 09:30', 930, true, {}])(
    'refuses the time %j',
    async (value) => {
      expect(await check('events.opens', value)).toBe(false)
    },
  )

  it.each(['Europe/Berlin', 'America/New_York', 'UTC', 'Europe/Kiev', null])(
    'accepts the time zone %j',
    async (value) => {
      expect(await check('events.zone', value)).toBe(true)
    },
  )

  it.each(['Mars/Olympus_Mons', 'Berlin', '', '+02:00', ' UTC', 2, false])(
    'refuses the time zone %j',
    async (value) => {
      expect(await check('events.zone', value)).toBe(false)
    },
  )

  function propsOf(blocks: SerializedBlock[], name: string): { properties: Record<string, unknown> } {
    return boundaryCast<{ properties: Record<string, unknown> }>(
      boundaryCast<{ $defs: Record<string, { properties: { props: unknown } }> }>(blockSchema(blocks), 'json').$defs[
        name
      ]?.properties.props,
      'json',
    )
  }

  it('gives a block prop the same checks, null in a draft also while it is required', () => {
    const blocks: SerializedBlock[] = [
      {
        name: 'hours',
        fields: {
          opens: { type: 'time', required: false, unique: false },
          closes: { type: 'time', required: true, unique: false },
          zone: { type: 'timeZone', required: false, unique: false },
        },
      },
    ]
    const props = propsOf(blocks, 'hours')
    expect(props.properties.opens).toEqual({
      anyOf: [{ type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' }, { type: 'null' }],
    })
    expect(props.properties.closes).toEqual({
      anyOf: [{ type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' }, { type: 'null' }],
    })
    expect(props.properties.zone).toEqual({ anyOf: [{ type: 'string', format: 'timezone' }, { type: 'null' }] })
  })

  it('refuses the removed precision time of a date field when the block schema is built', () => {
    const blocks: SerializedBlock[] = [
      {
        name: 'hours',
        fields: { opens: { type: 'datetime', required: false, unique: false, options: { precision: 'time' } } },
      },
    ]
    expect(() => blockSchema(blocks)).toThrow(
      'Block "hours", field "opens": the precision "time" of a date field was removed',
    )
  })
})

describe('zoneField', () => {
  const field = (type: string, extra: Record<string, unknown> = {}) => ({
    type,
    required: false,
    unique: false,
    ...extra,
  })

  it('is satisfied by a timeZone sibling with the same localized setting', () => {
    expect(
      zoneFieldProblems(
        { starts: field('datetime', { options: { zoneField: 'zone' } }), zone: field('timeZone') },
        'Block "event"',
        '',
      ),
    ).toEqual([])
  })

  it('names a sibling that does not exist, is no timeZone field, or differs in localized', () => {
    const problems = zoneFieldProblems(
      {
        a: field('datetime', { options: { zoneField: 'nope' } }),
        b: field('dateRange', { options: { zoneField: 'label' } }),
        c: field('datetime', { options: { zoneField: 'zone' }, localized: true }),
        label: field('text'),
        zone: field('timeZone'),
      },
      'Block "event"',
      '',
    )
    expect(problems.map((p) => [p.code, p.field])).toEqual([
      ['zone-field-missing', 'a'],
      ['zone-field-type', 'b'],
      ['zone-field-localized-mismatch', 'c'],
    ])
    expect(problems[0]?.message).toBe(
      'Block "event": the field "a" takes its time zone from zoneField "nope", but the same block declares no field "nope"',
    )
  })

  it('refuses a zone on a range of times of day, which has none', () => {
    const problems = zoneFieldProblems(
      { hours: field('dateRange', { options: { mode: 'time', zoneField: 'zone' } }), zone: field('timeZone') },
      'Block "hours"',
      '',
    )
    expect(problems.map((p) => p.code)).toEqual(['zone-field-mode'])
  })

  it('checks the date fields of a collection with the type and options its collectionsUi override gives', () => {
    const types = {
      events: {
        kind: 'multi' as const,
        fields: { starts: 'date', period: 'dateRange', zone: { type: 'timeZone' }, tag: 'text' },
      },
    }
    const ui = {
      events: {
        fieldOverrides: { starts: { options: { zoneField: 'zone' } }, period: { options: { zoneField: 'tag' } } },
      },
    }
    const problems = collectionZoneFieldProblems(types, {}, ui)
    expect(problems.map((p) => [p.code, p.field])).toEqual([['zone-field-type', 'events.period']])
    expect(problems[0]?.message).toBe(
      'collection "events": the field "period" takes its time zone from zoneField "tag", but "tag" is a "text" field; declare it as a timeZone field',
    )
    expect(
      collectionZoneFieldProblems(
        types,
        {},
        { events: { fieldOverrides: { starts: { options: { zoneField: 'gone' } } } } },
      )[0]?.code,
    ).toBe('zone-field-missing')
  })

  it('stops the block schema build and names the field', () => {
    const blocks: SerializedBlock[] = [
      { name: 'event', fields: { starts: field('datetime', { options: { zoneField: 'zone' } }) } },
    ]
    expect(() => blockSchema(blocks)).toThrow(
      'Block "event": the field "starts" takes its time zone from zoneField "zone"',
    )
  })

  it('counts a date field as covered by its zone field only when that field is required', () => {
    const blocks: SerializedBlock[] = [
      {
        name: 'event',
        fields: {
          fixed: field('datetime', { options: { zoneField: 'must' } }),
          open: field('datetime', { options: { zoneField: 'may' } }),
          range: field('dateRange', { options: { zoneField: 'must' } }),
          plain: field('datetime'),
          must: field('timeZone', { required: true }),
          may: field('timeZone'),
          rows: field('repeater', {
            options: {
              fields: {
                at: field('datetime', { options: { zoneField: 'z' } }),
                z: field('timeZone', { required: true }),
                bare: field('datetime', { options: { zoneField: 'must' } }),
              },
            },
          }),
        },
      },
    ]
    expect(siteZoneBlockFields(stampBlockFieldTypes(blocks, {}))).toEqual(['event.open', 'event.plain', 'event.rows'])
  })

  it('applies the same rule to the collection fields', () => {
    const types = {
      events: {
        kind: 'multi' as const,
        fields: {
          starts: 'date',
          period: 'dateRange',
          loose: 'date',
          must: { type: 'timeZone', required: true },
          may: 'timeZone',
        },
      },
    }
    const ui = {
      events: {
        fieldOverrides: {
          starts: { options: { zoneField: 'must' } },
          period: { options: { zoneField: 'may' } },
          loose: { options: { zoneField: 'must' } },
        },
      },
    }
    expect(siteZoneCollectionFields(types, {}, ui)).toEqual(['events.period'])
  })
})
