import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { withBlockMarks } from '../../block-marks'
import { applyBundledSchemas, fieldSchemasOf, withDeclaredBounds, withMarkedBodies } from './bundled-schemas'
import { tempDir } from '../../../../test-setup/temp-dir.ts'

const validate = {
  use: '@michaelthielemann/kestrel-validate-jsonschema',
  config: {
    schemas: { 'pages.body': '/build/pages.body.json', 'custom.body': '/app/schemas/custom.body.json' },
    watch: true,
  },
}
const other = { use: '@michaelthielemann/kestrel-content-default', config: {} }

afterEach(() => vi.unstubAllEnvs())

describe('applyBundledSchemas', () => {
  it('swaps only the schema keys the bundle knows and leaves other modules alone', () => {
    const out = applyBundledSchemas([other, validate], {
      mode: 'inline',
      schemas: { 'pages.body': { type: 'array' }, 'redirects.rules': { type: 'object' } },
    })
    expect(out[0]).toBe(other)
    expect(out[1]?.config).toEqual({
      schemas: { 'pages.body': { type: 'array' }, 'custom.body': '/app/schemas/custom.body.json' },
      watch: true,
    })
    expect(validate.config.schemas['pages.body']).toBe('/build/pages.body.json')
  })

  it('replaces paths with the build directory paths in dev mode', () => {
    const out = applyBundledSchemas([validate], {
      mode: 'paths',
      schemas: { 'pages.body': '/cache/.nuxt/kestrel/pages.body.json' },
    })
    expect(boundaryCast<{ schemas: Record<string, unknown> }>(out[0]?.config, 'json').schemas['pages.body']).toBe(
      '/cache/.nuxt/kestrel/pages.body.json',
    )
  })

  it("gives a mounted collection's body on the pages' block schema the bundled block schema too", () => {
    const mounted = {
      ...validate,
      config: { ...validate.config, schemas: { ...validate.config.schemas, 'blog.body': '/build/pages.body.json' } },
    }
    const out = applyBundledSchemas([mounted], { mode: 'inline', schemas: { 'pages.body': { type: 'array' } } })
    expect(boundaryCast<{ schemas: Record<string, unknown> }>(out[0]?.config, 'json').schemas['blog.body']).toEqual({
      type: 'array',
    })
  })

  it("gives a single collection's body the bundled block schema in a project without pages", () => {
    vi.stubEnv('KESTREL_BLOCK_SCHEMA', '/build/pages.body.json')
    const single = {
      ...validate,
      config: {
        schemas: { 'welcome.body': '/build/pages.body.json', 'imprint.body': '/app/schemas/imprint.body.json' },
      },
    }
    for (const [mode, bundled] of Object.entries({
      inline: { type: 'array' },
      paths: '/cache/.nuxt/kestrel/pages.body.json',
    })) {
      const out = applyBundledSchemas([single], { mode, schemas: { 'pages.body': bundled } })
      expect(out[0]?.config).toEqual({
        schemas: { 'welcome.body': bundled, 'imprint.body': '/app/schemas/imprint.body.json' },
      })
    }
  })

  it("rewrites the schemas a preset put into an entry's defaults, leaving config untouched", () => {
    const preset = {
      use: '@michaelthielemann/kestrel-validate-jsonschema',
      defaults: { from: 'preset', values: { schemas: { 'pages.body': '/build/pages.body.json' }, watch: true } },
    }
    const out = applyBundledSchemas([preset], { mode: 'inline', schemas: { 'pages.body': { type: 'array' } } })
    expect(out[0]?.config).toBeUndefined()
    expect(out[0]?.defaults).toEqual({
      from: 'preset',
      values: { schemas: { 'pages.body': { type: 'array' } }, watch: true },
    })
  })

  it('rewrites both layers independently when defaults and config each carry their own schemas', () => {
    const entry = {
      use: '@michaelthielemann/kestrel-validate-jsonschema',
      defaults: { from: 'preset', values: { schemas: { 'pages.body': '/build/pages.body.json' }, watch: true } },
      config: { schemas: { 'events.data': '/build/events.data.json' } },
    }
    const out = applyBundledSchemas([entry], {
      mode: 'inline',
      schemas: { 'pages.body': { type: 'array' }, 'events.data': { type: 'object' } },
    })
    expect(out[0]?.defaults).toEqual({
      from: 'preset',
      values: { schemas: { 'pages.body': { type: 'array' } }, watch: true },
    })
    expect(out[0]?.config).toEqual({ schemas: { 'events.data': { type: 'object' } } })
  })

  it('gives references-default the same bundled schemas as the validator', () => {
    const references = {
      use: '@michaelthielemann/kestrel-references-default',
      defaults: {
        from: 'preset',
        values: {
          targets: { media: { media: true } },
          schemas: {
            'pages.body': '/build/pages.body.json',
            'blog.body': '/build/pages.body.json',
            'settings.navigation': '/layer/schemas/settings.navigation.json',
          },
          watch: false,
        },
      },
    }
    const out = applyBundledSchemas([references], {
      mode: 'inline',
      schemas: { 'pages.body': { type: 'array' }, 'settings.navigation': { type: 'object' } },
    })
    expect(out[0]?.defaults).toEqual({
      from: 'preset',
      values: {
        targets: { media: { media: true } },
        schemas: {
          'pages.body': { type: 'array' },
          'blog.body': { type: 'array' },
          'settings.navigation': { type: 'object' },
        },
        watch: false,
      },
    })
  })
})

describe('withDeclaredBounds', () => {
  it('keeps a list closed that the schema of a file closes, its own id and references with it', () => {
    const own = {
      $id: 'settings.navigation',
      type: 'array',
      prefixItems: [{ $ref: '#/$defs/row' }],
      unevaluatedItems: false,
      $defs: { row: { type: 'object' } },
    }
    const bounds = { 'settings.navigation': { maxItems: 5 } }

    expect(schemasIn(withDeclaredBounds([entryWith(own)], bounds)[0])).toEqual({
      'settings.navigation': { allOf: [own, bounds['settings.navigation']] },
      'pages.body': '/build/pages.body.json',
    })
  })

  const bounds = { 'settings.navigation': { type: ['array', 'null'], maxItems: 3 } }
  const entryWith = (schema: unknown) => ({
    use: '@michaelthielemann/kestrel-validate-jsonschema',
    config: { schemas: { 'settings.navigation': schema, 'pages.body': '/build/pages.body.json' } },
  })
  const schemasIn = (entry: { config?: unknown } | undefined) =>
    boundaryCast<{ schemas: Record<string, unknown> }>(entry?.config, 'json').schemas

  it('adds the bounds to an inline schema and to one given as a file, and leaves the other schemas alone', () => {
    const dir = tempDir('kestrel-web-bounds-')
    const file = join(dir, 'settings.navigation.json')
    const own = {
      $id: 'settings.navigation',
      type: 'array',
      items: { $ref: '#/$defs/item' },
      $defs: { item: { type: 'object' } },
    }
    writeFileSync(file, JSON.stringify(own))
    for (const schema of [own, file]) {
      expect(schemasIn(withDeclaredBounds([entryWith(schema)], bounds)[0])).toEqual({
        'settings.navigation': { ...own, allOf: [bounds['settings.navigation']] },
        'pages.body': '/build/pages.body.json',
      })
    }
  })

  it('keeps the allOf a schema has', () => {
    expect(
      schemasIn(withDeclaredBounds([entryWith({ allOf: [{ minItems: 1 }] })], bounds)[0])['settings.navigation'],
    ).toEqual({ allOf: [{ minItems: 1 }, bounds['settings.navigation']] })
  })

  it('changes nothing without bounds, without a schema of the key, for a file it cannot read and in another module', () => {
    expect(withDeclaredBounds([entryWith('/gone.json')], bounds)).toEqual([entryWith('/gone.json')])
    expect(withDeclaredBounds([validate, other], bounds)).toEqual([validate, other])
    expect(withDeclaredBounds([entryWith({ type: 'array' })], {})).toEqual([entryWith({ type: 'array' })])
  })
})

describe('fieldSchemasOf', () => {
  it('answers what the booted server checks each field with: bundled, inline or read from a file, but nothing for the generated blocks', () => {
    vi.stubEnv('KESTREL_BLOCK_SCHEMA', '/build/pages.body.json')
    const dir = tempDir('field-schemas-')
    writeFileSync(join(dir, 'own.json'), JSON.stringify({ type: 'array' }))
    const entry = {
      use: validate.use,
      defaults: {
        from: 'preset',
        values: {
          schemas: {
            'pages.body': '/build/pages.body.json',
            'welcome.body': '/build/pages.body.json',
            'events.data': '/app/events.data.json',
            'events.hours': { type: 'object' },
          },
        },
      },
    }
    const own = {
      ...entry,
      config: {
        schemas: {
          ...entry.defaults.values.schemas,
          'events.rows': join(dir, 'own.json'),
          'events.gone': join(dir, 'gone.json'),
        },
      },
    }
    const bundle = {
      mode: 'inline',
      schemas: { 'pages.body': { type: 'array' }, 'events.data': { type: 'object', properties: {} } },
    }
    expect(fieldSchemasOf([other, entry], bundle)).toEqual({
      'events.data': { type: 'object', properties: {} },
      'events.hours': { type: 'object' },
    })
    expect(fieldSchemasOf([own], bundle)).toMatchObject({ 'events.rows': { type: 'array' } })
    expect(Object.keys(fieldSchemasOf([own], bundle))).not.toContain('events.gone')
  })

  it('gives a schema whose references go by an address as one the walk of the admin can follow, and one with a dead reference as it is', () => {
    const row = { type: 'object', properties: { label: { type: 'string' } }, additionalProperties: false }
    const byAddress = {
      $id: 'https://example.org/rows.json',
      type: 'array',
      items: { $ref: 'row.json' },
      $defs: { row: { $id: 'row.json', ...row } },
    }
    const dead = { type: 'array', items: { $ref: 'gone.json' } }
    const own = { use: validate.use, config: { schemas: { 'events.rows': byAddress, 'events.links': dead } } }
    expect(fieldSchemasOf([own], { mode: 'inline', schemas: {} })).toEqual({
      'events.rows': { type: 'array', items: { $ref: '#/$defs/row' }, $defs: { row } },
      'events.links': dead,
    })
  })
})

describe('withMarkedBodies', () => {
  const blocks = {
    items: { $ref: '#/$defs/node' },
    $defs: {
      node: { oneOf: [{ $ref: '#/$defs/panel' }] },
      panel: {
        type: 'object',
        properties: {
          type: { const: 'panel' },
          props: { type: 'object', properties: { text: { type: 'string', format: 'html' } } },
        },
      },
    },
  }
  const own = { type: 'array', maxItems: 3 }
  const isNotes = (key: string) => key === 'notes.body'
  const bundle = { mode: 'inline', schemas: { 'pages.body': blocks } }
  const entryWith = (schemas: Record<string, unknown>, use = '@michaelthielemann/kestrel-validate-jsonschema') => ({
    use,
    config: { schemas },
  })

  it("adds the protection of the blocks to a schema of the project, inline or given as a file, in the preset's defaults and in a config", () => {
    const file = join(tempDir('kestrel-web-own-body-'), 'notes.body.json')
    writeFileSync(file, JSON.stringify(own))
    const values = { schemas: { 'notes.body': file } }
    const [first, second] = withMarkedBodies(
      [
        { ...entryWith({ 'notes.body': own }), defaults: { from: 'preset', values } },
        entryWith({ 'notes.body': own }, '@michaelthielemann/kestrel-references-default'),
      ],
      bundle,
      isNotes,
    )
    const marked = { schemas: { 'notes.body': withBlockMarks(own, blocks) } }
    expect(first).toMatchObject({ config: marked, defaults: { from: 'preset', values: marked } })
    expect(second?.config).toEqual(marked)
  })

  it('names the schema and its file when a reference in it cannot be followed', () => {
    const file = join(tempDir('kestrel-web-own-body-'), 'notes.body.json')
    const unfollowed = { type: 'array', items: { $ref: 'https://example.org/block.json' } }
    writeFileSync(file, JSON.stringify(unfollowed))
    const reason = 'the reference "$ref": "https://example.org/block.json" at #/items cannot be followed'
    expect(() => withMarkedBodies([entryWith({ 'notes.body': file })], bundle, isNotes)).toThrow(
      `the schema of "notes.body", ${file}: ${reason}`,
    )
    expect(() =>
      withMarkedBodies(
        [entryWith({ 'notes.body': unfollowed })],
        { mode: 'inline', schemas: { ...bundle.schemas, 'notes.body': unfollowed } },
        isNotes,
      ),
    ).toThrow(`the schema of "notes.body", schemas/notes.body.json: ${reason}`)
    expect(() => withMarkedBodies([entryWith({ 'notes.body': unfollowed })], bundle, isNotes)).toThrow(
      `the schema of "notes.body": ${reason}`,
    )
  })

  it('takes a schema that accepts everything for one without a rule', () => {
    expect(
      withMarkedBodies([entryWith({ 'notes.body': true })], bundle, isNotes)[0]?.config.schemas['notes.body'],
    ).toEqual(withBlockMarks({}, blocks))
  })

  it('leaves the block schema, another field, a file it cannot read and another module alone', () => {
    const schemas = { 'pages.body': blocks, 'news.body': blocks, 'notes.data': own, 'gone.body': '/gone.json' }
    expect(withMarkedBodies([entryWith(schemas), other], bundle, (key) => key !== 'notes.data')).toEqual([
      entryWith(schemas),
      other,
    ])
  })

  it('points at the block schema when that cannot be read, so that the start names the missing file', () => {
    vi.stubEnv('KESTREL_BLOCK_SCHEMA', '/gone/pages.body.json')
    expect(
      withMarkedBodies([entryWith({ 'notes.body': own })], { mode: 'none', schemas: {} }, isNotes)[0]?.config.schemas[
        'notes.body'
      ],
    ).toBe('/gone/pages.body.json')
  })
})
