import { afterEach, describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import {
  assertFormField,
  blockErrorFromPointer,
  blockRowErrors,
  bodyErrorsOf,
  buildBody,
  emptyForField,
  fieldErrorsFromDetails,
  otherLocaleProblems,
  hasAdditionalPropertiesProblem,
  initialValues,
  mergeInFlightEdits,
  slugFromWire,
  slugToWire,
  stripLinkResolution,
  toSubmitResult, pruneBlockProps, rememberingValuesEqual, valuesEqual, writeKeys } from './edit-form'
import { registerFieldEmpty } from './field-empty'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import type { BlockRow } from './block-tree'
import { answeredFailure } from '../actions/__fixtures__/error-answers'

describe('toSubmitResult', () => {
  it('reports success with the record on a normal save', () => {
    const record = { id: 'p1', createdAt: 1, updatedAt: 2 }
    expect(toSubmitResult({ ok: true, result: { record } })).toEqual({ ok: true, record })
  })

  it('still reports success when the action succeeded with no body', () => {
    expect(toSubmitResult({ ok: true, result: { record: null } })).toEqual({ ok: true, record: null })
  })

  it('still reports success when the action carries no result at all', () => {
    expect(toSubmitResult({ ok: true })).toEqual({ ok: true, record: null })
  })

  it('reports failure when the action failed', () => {
    expect(toSubmitResult({ ok: false })).toEqual({ ok: false })
  })
})

describe('slugFromWire', () => {
  it('shows the start page slug as a blank field, and the same slug unchanged where there is no start page', () => {
    expect(slugFromWire('home', 'home')).toBe('')
    expect(slugFromWire('home')).toBe('home')
  })

  it('shows any other saved slug unchanged', () => {
    expect(slugFromWire('about-us')).toBe('about-us')
  })

  it('trims whitespace and treats non-strings as empty', () => {
    expect(slugFromWire('  about-us  ')).toBe('about-us')
    expect(slugFromWire(null)).toBe('')
    expect(slugFromWire(undefined)).toBe('')
  })

  it('shows the configured home slug as a blank field and "home" as an ordinary slug then', () => {
    expect(slugFromWire('start', 'start')).toBe('')
    expect(slugFromWire('home', 'start')).toBe('home')
  })

  it('sends a blank field as the configured home slug', () => {
    expect(slugToWire('', 'start')).toBe('start')
    expect(slugToWire('about-us', 'start')).toBe('about-us')
    expect(buildBody(['slug'], { slug: '' }, ['slug'], true, 'en', { field: 'slug', slug: 'start' })).toEqual({ locale: 'en', slug: 'start' })
  })

  it('round-trips a save + reload of a regular slug', () => {
    const wire = slugToWire('about-us')
    expect(slugFromWire(wire)).toBe('about-us')
  })
})

describe('initialValues', () => {
  it('defaults the reserved layout field to null, not an empty string', () => {
    const fields: Record<string, SerializedField> = {
      title: { type: 'text', required: false, unique: false, localized: false },
      layout: { type: 'text', required: false, unique: false, localized: false },
    }
    expect(initialValues(fields)).toEqual({ title: '', layout: null })
  })

  it('still honors an explicit default on the layout field', () => {
    const fields: Record<string, SerializedField> = {
      layout: { type: 'text', required: false, unique: false, localized: false, default: 'marketing' },
    }
    expect(initialValues(fields)).toEqual({ layout: 'marketing' })
  })
})

describe('empty value of a registered field type', () => {
  const field: SerializedField = { type: 'tags', required: false, unique: false, localized: false }

  afterEach(() => registerFieldEmpty('tags', () => null))

  it('gives every new value its own copy of an array or object', () => {
    const shared = { items: ['a'] }
    registerFieldEmpty('tags', () => shared)

    const first = initialValues({ tags: field })
    const second = initialValues({ tags: field })

    expect(first.tags).toEqual(shared)
    expect(first.tags).not.toBe(shared)
    expect(first.tags).not.toBe(second.tags)
    expect(emptyForField(field)).not.toBe(emptyForField(field))
  })

  it('leaves the registered value unchanged when a form mutates its copy', () => {
    const shared: string[] = []
    registerFieldEmpty('tags', () => shared)

    const values = initialValues({ tags: field })
    boundaryCast<string[]>(values.tags, 'json').push('x')

    expect(shared).toEqual([])
    expect(initialValues({ tags: field }).tags).toEqual([])
  })

  it('names the field type when its empty value cannot be copied', () => {
    registerFieldEmpty('tags', () => ({ make: () => 1 }))

    expect(() => emptyForField(field)).toThrow(/field type "tags".*JSON value/)
  })

  it('keeps a primitive empty value as it is', () => {
    registerFieldEmpty('tags', () => '#2266cc')

    expect(initialValues({ tags: field }).tags).toBe('#2266cc')
  })
})

describe('assertFormField', () => {
  const fields: Record<string, SerializedField> = { title: { type: 'text', required: false, unique: false, localized: true } }

  it('accepts a field the collection serves', () => {
    expect(() => assertFormField('title', fields, 'pages')).not.toThrow()
  })

  it('accepts the reserved layout field', () => {
    expect(() => assertFormField('layout', fields, 'pages')).not.toThrow()
  })

  it('throws for a name the collection does not serve, naming the field and the collection', () => {
    expect(() => assertFormField('blockAliases', fields, 'pages')).toThrow(/"blockAliases".*"pages"/)
  })
})

describe('slugToWire', () => {
  it('puts no address in place of a blank field where there is no start page', () => {
    expect(slugToWire('')).toBeNull()
    expect(slugToWire(null)).toBeNull()
  })

  it('maps a blank field to the start page slug, and back to blank on reload', () => {
    expect(slugToWire('', 'home')).toBe('home')
    expect(slugFromWire(slugToWire('', 'home'), 'home')).toBe('')
  })
})

describe('mergeInFlightEdits', () => {
  it('keeps a value typed after the save started', () => {
    const saved = { title: 'Old title' }
    const inFlight = { title: 'Old title' }
    const current = { title: 'New title typed during save' }
    expect(mergeInFlightEdits(saved, inFlight, current)).toEqual({ title: 'New title typed during save' })
  })

  it('replaces an untouched field with the server value', () => {
    const saved = { title: 'Old title', body: 'saved body' }
    const inFlight = { title: 'Old title', body: 'old body' }
    const current = { title: 'Old title', body: 'old body' }
    expect(mergeInFlightEdits(saved, inFlight, current)).toEqual({ title: 'Old title', body: 'saved body' })
  })

  it('treats a field typed back to the in-flight value as untouched', () => {
    const saved = { title: 'Old title' }
    const inFlight = { title: 'Old title' }
    const current = { title: 'Old title' }
    expect(mergeInFlightEdits(saved, inFlight, current)).toEqual({ title: 'Old title' })
  })
})

describe('stripLinkResolution', () => {
  it('drops path and broken from a resolved internal link value', () => {
    const value = { type: 'internal', collection: 'authors', id: 'a1', path: '/team/a1', hash: 'bio' }
    expect(stripLinkResolution(value)).toEqual({ type: 'internal', collection: 'authors', id: 'a1', hash: 'bio' })
  })

  it('drops broken without adding a path when the target could not be resolved', () => {
    const value = { type: 'internal', collection: 'authors', id: 'gone', broken: true }
    expect(stripLinkResolution(value)).toEqual({ type: 'internal', collection: 'authors', id: 'gone' })
  })

  it('leaves an external link value untouched', () => {
    const value = { type: 'external', url: 'https://example.com' }
    expect(stripLinkResolution(value)).toEqual(value)
  })

  it('strips an internal link nested arbitrarily deep inside repeater rows', () => {
    const value = [
      {
        heading: 'Section',
        blocks: [
          { kind: 'link', target: { type: 'internal', collection: 'pages', id: 'p1', path: '/x' } },
        ],
      },
    ]
    expect(stripLinkResolution(value)).toEqual([
      { heading: 'Section', blocks: [{ kind: 'link', target: { type: 'internal', collection: 'pages', id: 'p1' } }] },
    ])
  })

  it('leaves plain values and objects without a type discriminator untouched', () => {
    expect(stripLinkResolution('plain')).toBe('plain')
    expect(stripLinkResolution(null)).toBeNull()
    expect(stripLinkResolution({ path: '/not-a-link', broken: 'also not' })).toEqual({ path: '/not-a-link', broken: 'also not' })
  })
})

const t = catalogTranslate('en')

describe('blockErrorFromPointer', () => {
  const block = (id: string, overrides: Partial<BlockRow> = {}): BlockRow => ({ id, type: 'text', props: {}, ...overrides })

  it('captures the remaining pointer as a path when the error points into a repeater row', () => {
    const blocks = [block('b1')]
    const error = { pointer: '/0/props/tiles/0/link', message: 'must be object' }
    expect(blockErrorFromPointer(t, 'en', blocks, error)).toEqual({ blockId: 'b1', field: 'tiles', message: 'This field is required.', path: ['0', 'link'] })
  })

  it('leaves path undefined for a plain field-level error', () => {
    const blocks = [block('b1')]
    const error = { pointer: '/0/props/heading', message: 'must NOT have fewer than 1 characters' }
    const result = blockErrorFromPointer(t, 'en', blocks, error)
    expect(result?.path).toBeUndefined()
  })

  it('resolves a block nested inside a slot, still capturing the row path', () => {
    const child = block('c1')
    const parent = block('b1', { slots: { items: [child] } })
    const error = { pointer: '/0/slots/items/0/props/tiles/2/link', message: 'must be object' }
    expect(blockErrorFromPointer(t, 'en', [parent], error)).toEqual({ blockId: 'c1', field: 'tiles', message: 'This field is required.', path: ['2', 'link'] })
  })

  it('falls back to deriving the field from the message when the pointer has no props segment', () => {
    const blocks = [block('b1')]
    const error = { pointer: '/0', message: "must have required property 'heading'" }
    expect(blockErrorFromPointer(t, 'en', blocks, error)).toEqual({ blockId: 'b1', field: 'heading', message: 'This field is required.', path: undefined })
  })

  it('returns null when the block index cannot be resolved', () => {
    const blocks = [block('b1')]
    const error = { pointer: '/5/props/heading', message: 'bad' }
    expect(blockErrorFromPointer(t, 'en', blocks, error)).toBeNull()
  })
})

describe('blockRowErrors', () => {
  it('builds a RowErrorMap keyed by field name for path-bearing errors', () => {
    const errors = [{ field: 'tiles', message: 'This field is required.', path: ['0', 'link'] }]
    expect(blockRowErrors(errors)).toEqual({ tiles: { 0: { fields: { link: 'This field is required.' } } } })
  })

  it('ignores errors without a path or without a field', () => {
    const errors = [
      { field: 'heading', message: 'bad' },
      { message: 'no field either' },
    ]
    expect(blockRowErrors(errors)).toEqual({})
  })

  it('merges multiple row errors for the same repeater field', () => {
    const errors = [
      { field: 'tiles', message: 'This field is required.', path: ['0', 'link'] },
      { field: 'tiles', message: 'is required', path: ['1', 'label'] },
    ]
    expect(blockRowErrors(errors)).toEqual({
      tiles: {
        0: { fields: { link: 'This field is required.' } },
        1: { fields: { label: 'is required' } },
      },
    })
  })

  it('supports a nested repeater-in-repeater path', () => {
    const errors = [{ field: 'sections', message: 'bad', path: ['0', 'items', '1', 'label'] }]
    expect(blockRowErrors(errors)).toEqual({
      sections: { 0: { fields: { items: { rows: { 1: { fields: { label: 'bad' } } } } } } },
    })
  })
})

describe('pruneBlockProps', () => {
  const fields = { hero: { heading: {}, categories: {} }, quote: { text: {} } }

  it('drops props a block definition no longer declares', () => {
    const blocks = [{ id: 'a', type: 'hero', props: { heading: 'x', images: [1], categories: [] } }]
    expect(pruneBlockProps(blocks, fields)).toEqual([{ id: 'a', type: 'hero', props: { heading: 'x', categories: [] } }])
  })

  it('recurses into slots and leaves unknown block types untouched', () => {
    const blocks = [{ id: 'a', type: 'hero', props: { heading: 'x' }, slots: { default: [{ id: 'b', type: 'quote', props: { text: 't', stale: 1 } }, { id: 'c', type: 'legacy', props: { any: 1 } }] } }]
    expect(pruneBlockProps(blocks, fields)).toEqual([{ id: 'a', type: 'hero', props: { heading: 'x' }, slots: { default: [{ id: 'b', type: 'quote', props: { text: 't' } }, { id: 'c', type: 'legacy', props: { any: 1 } }] } }])
  })

  it('passes non-array values through', () => {
    expect(pruneBlockProps(null, fields)).toBeNull()
  })
})

describe('writeKeys', () => {
  const fields: Record<string, SerializedField> = {
    title: { type: 'text', required: true, unique: false, localized: true },
    status: { type: 'enum', required: true, unique: false, localized: true },
    layout: { type: 'text', required: false, unique: false, localized: false },
  }

  it('sends only the dirty keys for an existing translation', () => {
    expect(writeKeys(['title'], fields, false)).toEqual(['title'])
  })

  it('adds every localized field when the save creates a translation', () => {
    expect(writeKeys(['layout'], fields, true)).toEqual(['layout', 'title', 'status'])
  })
})

describe('buildBody', () => {
  const values = { title: 'Home', slug: '', rules: [{ from: '/a', to: '/b' }] }

  it('sends locale for a translatable form (Settings, Pages)', () => {
    expect(buildBody(['title'], values, [], true, 'en')).toEqual({ locale: 'en', title: 'Home' })
  })

  it('omits locale for a form with no localized fields (Redirects)', () => {
    expect(buildBody(['rules'], values, [], false, 'en')).toEqual({ rules: [{ from: '/a', to: '/b' }] })
  })

  it('still converts slug fields to their wire form either way', () => {
    const startPage = { field: 'slug', slug: 'home' }
    expect(buildBody(['slug'], values, ['slug'], false, 'en', startPage)).toEqual({ slug: 'home' })
    expect(buildBody(['slug'], values, ['slug'], true, 'en', startPage)).toEqual({ locale: 'en', slug: 'home' })
    expect(buildBody(['slug'], values, ['slug'], false, 'en')).toEqual({ slug: null })
  })
})

describe('hasAdditionalPropertiesProblem', () => {
  it('is true when the answer lists a refused property', () => {
    expect(hasAdditionalPropertiesProblem({ unknownProperties: [{ path: '$', property: 'locale' }] })).toBe(true)
    expect(hasAdditionalPropertiesProblem({ unknownProperties: [{ path: '/0/props', property: 'colour' }] })).toBe(true)
  })

  it('does not read the wording of a problem', () => {
    expect(hasAdditionalPropertiesProblem({ problems: [{ path: '$.locale', message: 'is not allowed by additionalProperties: false' }] })).toBe(false)
    expect(hasAdditionalPropertiesProblem({ problems: [{ path: '/', message: 'unexpected property "locale"' }] })).toBe(false)
  })

  it('stays false without a refused property', () => {
    expect(hasAdditionalPropertiesProblem({ problems: [{ path: '$.title', message: "must have required property 'title'" }], unknownProperties: [] })).toBe(false)
    expect(hasAdditionalPropertiesProblem({})).toBe(false)
    expect(hasAdditionalPropertiesProblem(undefined)).toBe(false)
  })
})

describe('fieldErrorsFromDetails', () => {
  const keys = ['title', 'slug', 'status']

  it('maps structured field errors to the form fields', () => {
    expect(fieldErrorsFromDetails({ fields: [{ field: 'title', message: 'is required' }, { field: 'slug', message: 'is not unique' }] }, keys))
      .toEqual([{ field: 'title', message: 'is required' }, { field: 'slug', message: 'is not unique' }])
  })

  it('drops fields the form does not know and keeps the first message per field', () => {
    expect(fieldErrorsFromDetails({ fields: [{ field: 'nope', message: 'x' }, { field: 'title', message: 'first' }, { field: 'title', message: 'second' }] }, keys))
      .toEqual([{ field: 'title', message: 'first' }])
  })

  it('reads a top-level schema problem as the error of its field, after the structured field errors', () => {
    expect(fieldErrorsFromDetails({ fields: [{ field: 'slug', message: 'is not unique' }], problems: [{ path: '$.title', message: 'must be string' }, { path: '/status', message: 'must be string' }, { path: '$.slug', message: 'must be string' }] }, keys))
      .toEqual([{ field: 'slug', message: 'is not unique' }, { field: 'title', message: 'must be string' }, { field: 'status', message: 'must be string' }])
  })

  it('reads a problem per locale as the error of its field only for the locale being edited', () => {
    const where = { locale: 'de', locales: ['de', 'en'] }
    expect(fieldErrorsFromDetails({ problems: [{ path: '$.title.en', message: 'x' }, { path: '/slug/de', message: 'y' }] }, keys, where))
      .toEqual([{ field: 'slug', message: 'y' }])
    expect(fieldErrorsFromDetails({ problems: [{ path: '$.title.de', message: 'x' }] }, keys)).toEqual([])
  })

  it('lists the problems of other locales with their language', () => {
    const where = { locale: 'de', locales: ['de', 'en'] }
    expect(otherLocaleProblems({ problems: [{ path: '$.title.en', message: 'x' }, { path: '$.title.de', message: 'y' }, { path: '$.title.nope', message: 'z' }] }, keys, where))
      .toEqual([{ field: 'title', locale: 'en', message: 'x' }])
  })

  it('leaves schema problems inside a field, on the document or on an unknown field to the callers that read them', () => {
    expect(fieldErrorsFromDetails({ problems: [{ path: '$.title.de', message: 'x' }, { path: '/0/props/a', message: 'x' }, { path: '$', message: 'x' }, { path: '$.nope', message: 'x' }] }, keys)).toEqual([])
  })

  it('ignores malformed entries and missing details', () => {
    expect(fieldErrorsFromDetails(undefined, keys)).toEqual([])
    expect(fieldErrorsFromDetails({}, keys)).toEqual([])
    expect(fieldErrorsFromDetails({ fields: [boundaryCast<{ field: string, message: string }>({ field: 'title' }, 'json')] }, keys)).toEqual([])
  })
})

describe('bodyErrorsOf', () => {
  const pointers = [
    { pointer: '/0/props/heading', message: 'must be string' },
    { pointer: '/1/props/heading', message: 'must be string' },
    { pointer: '/2/slots/items/0/props/heading', message: 'must be string' },
  ]

  it('reads the block problems of a booted kestrel\'s answer from its problems, whatever its message says', () => {
    expect(bodyErrorsOf({ ...answeredFailure('blockSchema'), message: 'refused' }, 'pages.body')).toEqual(pointers)
  })

  it('reads one problem of a value that fits neither its type nor the null branch', () => {
    const problems = [{ path: '/0/props/heading', message: 'must be string' }, { path: '/0/props/heading', message: 'must be null' }]
    expect(bodyErrorsOf({ message: 'refused', step: 'validate.check:pages.body', details: { problems } }, 'pages.body')).toEqual([{ pointer: '/0/props/heading', message: 'must be string' }])
  })

  it('reads nothing from the message of an answer without step or problems', () => {
    expect(bodyErrorsOf({ message: answeredFailure('blockSchema').message }, 'pages.body')).toEqual([])
  })

  it('reads nothing from the problems of another check', () => {
    expect(bodyErrorsOf({ ...answeredFailure('navigationRows'), message: 'refused' }, 'pages.body')).toEqual([])
  })
})

describe('rememberingValuesEqual', () => {
  it('answers like valuesEqual', () => {
    const equal = rememberingValuesEqual()
    const pairs: [unknown, unknown][] = [
      [{ a: [1, { b: 'x' }] }, { a: [1, { b: 'x' }] }],
      [{ a: [1, { b: 'x' }] }, { a: [1, { b: 'y' }] }],
      [[1, 2], [1, 2, 3]],
      [{ a: 1 }, { b: 1 }],
      [null, {}],
      ['x', 'x'],
    ]
    for (const [a, b] of pairs) expect(equal(a, b)).toBe(valuesEqual(a, b))
  })

  it('compares a pair of objects it found equal once, and answers from memory after that', () => {
    const equal = rememberingValuesEqual()
    let reads = 0
    const saved = { text: 'Hello' }
    const current = { get text() { reads++; return 'Hello' } }

    expect(equal([current], [saved])).toBe(true)
    expect(equal([current], [saved])).toBe(true)
    expect(reads).toBe(1)
  })

  it('does not remember a pair that differed', () => {
    const equal = rememberingValuesEqual()
    let reads = 0
    const saved = { text: 'Hello' }
    const current = { get text() { reads++; return 'Bye' } }

    expect(equal(current, saved)).toBe(false)
    expect(equal(current, saved)).toBe(false)
    expect(reads).toBe(2)
  })
})
