import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { silentLogger } from '@michaelthielemann/kestrel'
import { boundaryCast } from '@michaelthielemann/kestrel/cast'
import { tempDir } from '../../../test-setup/temp-dir.ts'
import type { ContentModelType } from '#kestrel/pipelines'
import { contentTypes } from '../../../playground/shared/model'
import type { SerializedFieldOverride } from '../collections-ui'
import type { SerializedField } from '../app/types/kestrel'
import { blockSchema } from '../block-schema'
import type { FieldTypes } from '../field-types'
import { ADMIN_PASSWORD, bootPlaygroundPreset, type BootedPreset, type BootOptions } from './__fixtures__/boot-preset'

type Values = Record<string, unknown>

const DIRTY = '<p>High tide</p><img src="buoy.png" onerror="alert(1)"><script>alert(1)</script>'
const CLEAN = '<p>High tide</p><img src="buoy.png" />'
const UNSAFE = { type: 'external', url: 'javascript:alert(1)' }
const SAFE = { type: 'external', url: 'https://example.org/tides' }

const html = { type: 'string', format: 'html' }
const either = {
  oneOf: [
    { type: 'object', properties: { type: { const: 'note' }, html } },
    { type: 'object', properties: { type: { const: 'quote' }, html, by: { type: 'string' } }, required: ['by'] },
  ],
}

const fieldTypes: FieldTypes = {
  either: { storage: 'json', schema: either },
  marked: { storage: 'json', schema: { type: 'object', properties: { type: { const: 'note' }, html } } },
  mixed: { storage: 'json', schema: { anyOf: [...either.oneOf, html] } },
  lines: { storage: 'json', schema: { type: ['array', 'null'], maxItems: 2 } },
  target: { storage: 'json', schema: { type: ['object', 'null'] } },
  motto: { storage: 'text', schema: { type: ['string', 'null'], maxLength: 80 } },
  loose: { storage: 'json', schema: { anyOf: [{ type: 'object', properties: { html } }, { type: 'string' }] } },
  passage: {
    storage: 'richtext',
    schema: {
      anyOf: [
        { ...html, maxLength: 9 },
        { type: 'string', maxLength: 80 },
      ],
    },
  },
  free: { storage: 'richtext', schema: {} },
  wide: { storage: 'richtext', schema: { anyOf: [{ type: 'object', properties: { html } }, { type: 'string' }] } },
}
const UNIONS = ['either', 'marked', 'mixed']
const WIDE = 'wide'

const cell = (type: string): SerializedField => ({ type, required: false, unique: false })
const rows = { type: 'repeater', options: { fields: { text: { type: 'richtext' }, target: { type: 'link' } } } }

const status: ContentModelType<string>['fields'][string] = {
  type: 'enum',
  options: ['draft', 'published'],
  required: true,
}
const workflow = { field: 'status', live: 'published', draft: 'draft' }
const exhibits: ContentModelType<string> = {
  kind: 'multi',
  fields: {
    name: { type: 'text', required: true },
    status,
    ...Object.fromEntries(
      UNIONS.flatMap((type) => [
        [type, { type }],
        [`${type}Shown`, { type: 'json' }],
        [`${type}Rows`, { type: 'json' }],
      ]),
    ),
    lines: { type: 'lines' },
    target: { type: 'target' },
    motto: { type: 'motto' },
    intro: { type: 'richtext', localized: true },
    passage: { type: 'passage' },
    free: { type: 'free' },
    wide: { type: WIDE },
    wideRows: { type: 'json' },
    story: { type: 'richtext', localized: true },
  },
}
const texts: ContentModelType<string>['fields'] = {
  story: { type: 'richtext' },
  intro: { type: 'richtext' },
  wide: { type: WIDE },
  wideRows: { type: 'json' },
}
const notices: ContentModelType<string> = {
  kind: 'multi',
  fields: { name: { type: 'text', required: true }, status, body: { type: 'richtext' } },
}
const cabinet: ContentModelType<string> = { kind: 'single', fields: { ...texts, body: { type: 'richtext' } } }
const settings: ContentModelType<string> = {
  ...contentTypes.settings,
  fields: { ...contentTypes.settings.fields, ...texts },
}

const fieldOverrides: Record<string, SerializedFieldOverride> = {
  ...Object.fromEntries(
    UNIONS.flatMap((type) => [
      [`${type}Shown`, { type }],
      [`${type}Rows`, { type: 'repeater', options: { fields: { cell: { type } } } }],
    ]),
  ),
  lines: rows,
  target: { type: 'link' },
  motto: { type: 'richtext' },
  intro: { type: 'loose' },
  wideRows: { type: 'repeater', options: { fields: { cell: { type: WIDE } } } },
}
const { intro: shownIntro = {}, wideRows: shownRows = {} } = fieldOverrides
const textOverrides = { intro: shownIntro, wideRows: shownRows }

describe('what the server stores of a declared field type', () => {
  let appRoot: string
  let preset: BootedPreset | undefined
  let headers: Record<string, string> = {}

  const start = async (options: BootOptions = {}): Promise<void> => {
    preset = await bootPlaygroundPreset(
      appRoot,
      { roles: { admin: ['*'] }, anonymous: ['media.read'] },
      {
        collections: { exhibits, notices, cabinet, settings },
        collectionsUi: {
          notices: { label: { singular: 'Notice', plural: 'Notices' }, workflow },
          cabinet: { label: { singular: 'Cabinet' }, fieldOverrides: textOverrides },
          settings: { label: { singular: 'Settings' }, fieldOverrides: textOverrides },
          exhibits: { label: { singular: 'Exhibit', plural: 'Exhibits' }, workflow, fieldOverrides },
        },
        fieldTypes,
        logger: silentLogger,
        ...options,
      },
    )
    headers = await preset.login('admin', ADMIN_PASSWORD)
  }

  const run = async (
    pipeline: string,
    input: { params?: Record<string, string>; query?: Values; body?: Values },
  ): Promise<{ status: number; error: string | undefined; result: Values }> => {
    if (preset === undefined) throw new Error('expected a booted server')
    const answer = await preset.call(pipeline, pipeline, { headers, ...input, query: { locale: 'de', ...input.query } })
    return { status: answer.status, error: answer.error, result: boundaryCast<Values>(answer.result ?? {}, 'host') }
  }

  const storedField = async (field: string, value: unknown): Promise<unknown> => {
    const { status, error, result } = await run('createExhibits', {
      body: { locale: 'de', name: 'Tides', status: 'draft', [field]: value },
    })
    if (status !== 200) return { refused: status, names: (error ?? '').includes(`exhibits.${field}`) }
    return (await run('readAnyExhibits', { params: { id: String(result.id) } })).result[field]
  }

  let page = 0
  const storedProp = async (block: string, value: unknown): Promise<unknown> => {
    const body = [{ id: 'b1', type: block, props: { cell: value } }]
    page += 1
    const { status, error, result } = await run('createPage', {
      body: { locale: 'de', title: 'Tides', slug: `tides-${page}`, status: 'draft', body },
    })
    if (status !== 200) return { refused: status, names: (error ?? '').includes('pages.body') }
    const read = boundaryCast<{ props: Values }[]>(
      (await run('readAnyPage', { params: { id: String(result.id) } })).result.body,
      'host',
    )
    return read[0]?.props.cell
  }

  const REFUSED = { refused: 400, names: true }

  beforeEach(() => {
    appRoot = tempDir('kestrel-web-declared-types-')
    process.env.KESTREL_APP_ROOT = appRoot
    process.env.KESTREL_BLOCK_SCHEMA = join(appRoot, 'pages.body.json')
    mkdirSync(join(appRoot, 'schemas'))
    writeFileSync(join(appRoot, 'schemas', 'notices.body.json'), JSON.stringify(fieldTypes[WIDE]?.schema))
    writeFileSync(
      process.env.KESTREL_BLOCK_SCHEMA,
      JSON.stringify(
        blockSchema(
          [...UNIONS, WIDE].map((name) => ({ name, fields: { cell: cell(name) } })),
          fieldTypes,
        ),
      ),
    )
  })

  afterEach(async () => {
    await preset?.kestrel.stop()
    preset = undefined
    delete process.env.KESTREL_APP_ROOT
    delete process.env.KESTREL_BLOCK_SCHEMA
    rmSync(appRoot, { recursive: true, force: true })
  })

  it.each(UNIONS)(
    'sanitizes or refuses a value of a union that marks HTML, one without a type member included: %s',
    async (type) => {
      await start()
      const untyped = type === 'either' ? REFUSED : { html: CLEAN }
      const places: Record<string, (value: unknown) => Promise<unknown>> = {
        'a block': (value) => storedProp(type, value),
        'a field of the type': (value) => storedField(type, value),
        'a json field shown as the type': (value) => storedField(`${type}Shown`, value),
        'a row': async (value) => {
          const stored = await storedField(`${type}Rows`, [{ cell: value }])
          return Array.isArray(stored) ? boundaryCast<{ cell: unknown }[]>(stored, 'host')[0]?.cell : stored
        },
      }
      for (const [place, stored] of Object.entries(places)) {
        expect(await stored({ type: 'note', html: DIRTY }), place).toEqual({ type: 'note', html: CLEAN })
        expect(await stored({ html: DIRTY }), `${place}, without a type`).toEqual(untyped)
        expect(await stored({ type: 'other', html: DIRTY }), `${place}, of an unknown type`).toEqual(REFUSED)
        expect(await stored([DIRTY]), `${place}, a list`).toEqual(REFUSED)
        if (type === 'mixed') expect(await stored(DIRTY), `${place}, a text`).toBe(CLEAN)
      }
    },
    60_000,
  )

  it('protects a field of a declared type as the type the admin shows it as, and still holds it to its own schema', async () => {
    await start()
    expect(await storedField('lines', [{ text: DIRTY, target: SAFE }])).toEqual([{ text: CLEAN, target: SAFE }])
    expect(await storedField('lines', [{ target: UNSAFE }])).toEqual(REFUSED)
    expect(await storedField('lines', [{}, {}, {}])).toEqual(REFUSED)
    expect(await storedField('target', SAFE)).toEqual(SAFE)
    expect(await storedField('target', UNSAFE)).toEqual(REFUSED)
    expect(await storedField('motto', DIRTY)).toBe(CLEAN)
    expect(await storedField('motto', 'a'.repeat(81))).toEqual(REFUSED)
  }, 60_000)

  it('sanitizes a field stored as rich text as a whole, whatever its type or the type it is shown as says about a text', async () => {
    await start()
    expect(await storedField('intro', DIRTY)).toBe(CLEAN)
    expect(await storedField('passage', DIRTY)).toBe(CLEAN)
    expect(await storedField('passage', 'a'.repeat(81))).toEqual(REFUSED)
  }, 60_000)

  it('sanitizes a text in every place that is stored as rich text, although the schema of the project marks HTML in an object only', async () => {
    await start()
    const inSingle =
      (get: string, set: string, base: Values = {}) =>
      async (values: Values): Promise<Values> => {
        const { updatedAt } = (await run(get, {})).result
        const { status, error } = await run(set, {
          query: { expectedUpdatedAt: String(updatedAt ?? 0) },
          body: { locale: 'de', ...base, ...values },
        })
        expect(status, error).toBe(200)
        return (await run(get, {})).result
      }
    const inNotice = async (values: Values): Promise<Values> => {
      const { result, error } = await run('createNotices', {
        body: { locale: 'de', name: 'Tides', status: 'draft', ...values },
      })
      expect(result.id, error).toBeTruthy()
      return (await run('readAnyNotices', { params: { id: String(result.id) } })).result
    }
    const fields = { story: DIRTY, intro: DIRTY, wide: DIRTY, wideRows: [{ cell: DIRTY }] }
    const cleaned = { story: CLEAN, intro: CLEAN, wide: CLEAN, wideRows: [{ cell: CLEAN }] }
    const { result: entry } = await run('createExhibits', { body: { locale: 'de', name: 'Tides', status: 'draft' } })
    for (const field of ['story', 'intro', 'wide']) {
      expect.soft(await storedField(field, DIRTY), field).toBe(CLEAN)
      const params = { id: String(entry.id) }
      const expectedUpdatedAt = String((await run('readAnyExhibits', { params })).result.updatedAt)
      expect
        .soft(
          (
            await run('updateExhibits', {
              params,
              query: { expectedUpdatedAt },
              body: { locale: 'de', [field]: DIRTY },
            })
          ).status,
          field,
        )
        .toBe(200)
      expect.soft((await run('readAnyExhibits', { params })).result[field], field).toBe(CLEAN)
    }
    expect.soft(await storedField('wideRows', [{ cell: DIRTY }])).toEqual([{ cell: CLEAN }])
    expect.soft(await storedProp(WIDE, DIRTY), 'a block').toBe(CLEAN)
    expect
      .soft(await inSingle('getCabinet', 'setCabinet')({ ...fields, body: DIRTY }), 'a single collection')
      .toMatchObject({ ...cleaned, body: CLEAN })
    expect
      .soft(
        await inSingle('getSettings', 'setSettings', { title: 'Tides', mounts: { blog: null } })(fields),
        'the settings',
      )
      .toMatchObject(cleaned)
    expect.soft(await inNotice({ body: DIRTY }), 'the body of a collection').toMatchObject({ body: CLEAN })
  }, 60_000)

  const COPIES = [
    {
      entry: 'a collection entry',
      names: ['createExhibits', 'readAnyExhibits', 'saveExhibitsWorkingCopy', 'exhibitsWorkingCopy'],
      values: { name: 'Tides' },
      fields: ['exhibits.intro', 'exhibits.passage', 'exhibits.free', 'exhibits.story'],
    },
    {
      entry: 'a page',
      names: ['createPage', 'readAnyPage', 'savePageWorkingCopy', 'pageWorkingCopy'],
      values: { title: 'Tides', slug: 'tides', body: [] },
      fields: ['pages.teaser', 'pages.aside'],
    },
  ]

  it('sanitizes the text of a body stored as rich text in a working copy, and starts without a warning about HTML that is not cleaned', async () => {
    await start({
      workingCopy: true,
      pageFields: { aside: { type: 'richtext' } },
      pageOverrides: { aside: { type: 'loose' } },
    })
    expect(
      boundaryCast<{ check?: string }[]>(preset?.kestrel.warnings ?? [], 'host').filter(
        ({ check }) => check === 'html-not-cleaned',
      ),
    ).toEqual([])
    const { result, error } = await run('createNotices', { body: { locale: 'de', name: 'Tides', status: 'published' } })
    expect(result.id, error).toBeTruthy()
    const params = { id: String(result.id) }
    for (const value of [DIRTY, { html: DIRTY }]) {
      const copy = await run('noticesWorkingCopy', { params })
      const expectedUpdatedAt = String(copy.result.updatedAt ?? result.updatedAt)
      expect(
        await run('saveNoticesWorkingCopy', {
          params,
          query: { expectedUpdatedAt },
          body: { locale: 'de', name: 'Tides', body: value },
        }),
      ).toMatchObject({ status: 200 })
      expect((await run('noticesWorkingCopy', { params })).result.snapshot).toMatchObject({
        body: typeof value === 'string' ? CLEAN : { html: CLEAN },
      })
    }
  }, 60_000)

  it.each(COPIES)(
    'keeps nothing but sanitized texts for the fields stored as rich text in the working copy of $entry',
    async ({ names: [create = '', read = '', save = '', copy = ''], values, fields }) => {
      await start({
        workingCopy: true,
        pageFields: { teaser: { type: 'richtext', localized: true }, aside: { type: 'richtext' } },
        pageOverrides: { aside: { type: 'loose' } },
      })
      for (const locale of ['de', 'en']) {
        const localized = { ...values, ...('slug' in values ? { slug: `tides-${locale}` } : {}), locale }
        const { result, error } = await run(create, { query: { locale }, body: { ...localized, status: 'published' } })
        expect(result.id, error).toBeTruthy()
        const params = { id: String(result.id) }
        const saved = async (values: Values): Promise<{ status: number; error: string | undefined }> => {
          const expectedUpdatedAt = String((await run(read, { params, query: { locale } })).result.updatedAt)
          return run(save, { params, query: { locale, expectedUpdatedAt }, body: { ...localized, ...values } })
        }
        for (const target of fields) {
          const field = target.slice(target.indexOf('.') + 1)
          for (const value of [{ html: DIRTY }, [DIRTY]]) {
            const refused = await saved({ [field]: value })
            expect
              .soft([refused.status, refused.error], `${target} in ${locale}: ${JSON.stringify(value)}`)
              .toEqual([400, expect.stringContaining(target)])
            expect
              .soft(JSON.stringify((await run(copy, { params, query: { locale } })).result), target)
              .not.toContain('<script>')
          }
        }
        const texts = await saved(
          Object.fromEntries(fields.map((target) => [target.slice(target.indexOf('.') + 1), DIRTY])),
        )
        expect(texts.status, texts.error).toBe(200)
        expect((await run(copy, { params, query: { locale } })).result.snapshot).toMatchObject(
          Object.fromEntries(fields.map((target) => [target.slice(target.indexOf('.') + 1), CLEAN])),
        )
      }
    },
    120_000,
  )
})
