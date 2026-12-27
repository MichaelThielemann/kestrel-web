import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { catalogEntry } from '../../i18n/__fixtures__/catalog-translate'
import { validationKeys } from '../validation-text'
import { fieldProblems, validateField, type ValidationProblem } from './field-validate'

const link: FieldDef = { type: 'link', required: false, unique: false }

describe('validateField for a link field', () => {
  it('flags an external target the server refuses', () => {
    expect(validateField(link, { type: 'external', url: 'javascript:alert(1)' })).toEqual({
      key: 'validation.linkAddress',
    })
    expect(validateField(link, { type: 'external', url: 'kontakt' })).toEqual({ key: 'validation.linkAddress' })
  })

  it('accepts web, mail, phone and site-relative targets', () => {
    for (const url of ['https://example.com', 'mailto:a@example.com', 'tel:+4930', '/kontakt', '#top']) {
      expect(validateField(link, { type: 'external', url })).toBeNull()
    }
    expect(validateField(link, { type: 'internal', collection: 'pages', id: '1' })).toBeNull()
  })
})

describe('validateField for a datetime field', () => {
  const datetime = (options: Record<string, unknown> = {}, required = false) =>
    boundaryCast<FieldDef>({ type: 'datetime', required, unique: false, options }, 'json')

  it('accepts a stored timestamp', () => {
    expect(validateField(datetime(), 1_767_225_600_000)).toBeNull()
    expect(validateField(datetime({ precision: 'date' }), 0)).toBeNull()
  })

  it('refuses a number that is not a point in time', () => {
    expect(validateField(datetime(), Number.NaN)).toEqual({ key: 'validation.invalidDateTime' })
    expect(validateField(datetime(), Number.POSITIVE_INFINITY)).toEqual({ key: 'validation.invalidDateTime' })
  })

  it('reports an empty required field and nothing for an empty optional one', () => {
    expect(validateField(datetime({}, true), null)).toEqual({ key: 'validation.required' })
    expect(validateField(datetime(), null)).toBeNull()
    expect(validateField(datetime(), '')).toBeNull()
  })

  it('refuses a string and an object, which no datetime field stores', () => {
    expect(validateField(datetime(), { start: 1, end: 2 })).toEqual({ key: 'validation.invalidDateTime' })
    expect(validateField(datetime({ precision: 'date' }), '2026-03-04')).toEqual({ key: 'validation.invalidDateTime' })
    expect(validateField(datetime({ precision: 'datetime' }), '10:30')).toEqual({ key: 'validation.invalidDateTime' })
  })
})

describe('validateField for a repeater field', () => {
  const rows = (n: number) => Array.from({ length: n }, () => ({}))
  const repeater = (options: Record<string, unknown>, required = false) =>
    boundaryCast<FieldDef>({ type: 'repeater', required, unique: false, options: { fields: {}, ...options } }, 'json')

  it('refuses a list with fewer rows than its minimum, naming both numbers, and says of an optional one that it may stay empty', () => {
    expect(validateField(repeater({ min: 2 }), rows(1))).toEqual({
      key: 'validation.underItems',
      params: { count: 1, min: 2 },
      mayStayEmpty: true,
    })
    expect(validateField(repeater({ min: 2 }, true), rows(1))).toEqual({
      key: 'validation.underItems',
      params: { count: 1, min: 2 },
    })
    expect(validateField(repeater({ min: 2 }), rows(2))).toBeNull()
    expect(validateField(repeater({ min: 2 }), rows(5))).toBeNull()
  })

  it('treats an empty list as unset: only a required repeater refuses it', () => {
    expect(validateField(repeater({ min: 2 }), [])).toBeNull()
    expect(validateField(repeater({ min: 2 }), null)).toBeNull()
    expect(validateField(repeater({ min: 2 }, true), [])).toEqual({ key: 'validation.required' })
  })

  it('refuses a list with more rows than its maximum, naming the maximum', () => {
    expect(validateField(repeater({ max: 2 }), rows(3))).toEqual({
      key: 'validation.overItems',
      params: { n: 3, max: 2 },
    })
    expect(validateField(repeater({ max: 2 }), rows(2))).toBeNull()
  })

  it('refuses a list above the maximum of a media field with several files and of a choice field with several choices', () => {
    const media = (options: Record<string, unknown>) =>
      boundaryCast<FieldDef>({ type: 'media', required: false, unique: false, options }, 'json')
    const choice = (options: Record<string, unknown>) =>
      boundaryCast<FieldDef>(
        {
          type: 'choice',
          required: false,
          unique: false,
          options: { choices: [{ value: 'a' }, { value: 'b' }, { value: 'c' }], ...options },
        },
        'json',
      )
    expect(validateField(media({ multiple: true, max: 2 }), ['x', 'y', 'z'])).toEqual({
      key: 'validation.overFiles',
      params: { n: 3, max: 2 },
    })
    expect(validateField(media({ multiple: true, max: 2 }), ['x', 'y'])).toBeNull()
    expect(validateField(choice({ multiple: true, max: 2 }), ['a', 'b', 'c'])).toEqual({
      key: 'validation.overChoices',
      params: { n: 3, max: 2 },
    })
    expect(validateField(choice({ multiple: true, max: 2 }), ['a', 'b'])).toBeNull()
    expect(validateField(choice({ multiple: true }), ['a', 'b', 'c'])).toBeNull()
  })

  it('refuses fewer files, choices and entries than the minimum, and takes none at all', () => {
    const several = (type: string, own: Record<string, unknown>) =>
      boundaryCast<FieldDef>({ type, required: false, unique: false, ...own }, 'json')
    const cases: [FieldDef, ValidationProblem['key']][] = [
      [several('media', { options: { multiple: true, min: 3 } }), 'validation.underFiles'],
      [
        several('choice', {
          options: { multiple: true, min: 3, choices: ['a', 'b', 'c'].map((value) => ({ value, label: value })) },
        }),
        'validation.underChoices',
      ],
      [
        several('relation', { relation: { collection: 'pages', many: true }, options: { min: 3 } }),
        'validation.underEntries',
      ],
    ]
    for (const [field, key] of cases) {
      expect(validateField(field, ['a', 'b'])).toEqual({ key, params: { count: 2, min: 3 }, mayStayEmpty: true })
      expect(validateField(field, ['a', 'b', 'c'])).toBeNull()
      expect(validateField(field, [])).toBeNull()
    }
  })

  it('refuses more entries than the maximum of a relation field that takes several', () => {
    const relation = boundaryCast<FieldDef>(
      {
        type: 'relation',
        required: false,
        unique: false,
        relation: { collection: 'pages', many: true },
        options: { max: 1 },
      },
      'json',
    )
    expect(validateField(relation, ['a', 'b'])).toEqual({ key: 'validation.overEntries', params: { n: 2, max: 1 } })
    expect(validateField(relation, ['a'])).toBeNull()
  })

  it('ignores a minimum that is no positive whole number', () => {
    expect(validateField(repeater({ min: 0 }), rows(1))).toBeNull()
    expect(validateField(repeater({ min: 1.5 }), rows(1))).toBeNull()
    expect(validateField(repeater({ min: '2' }), rows(1))).toBeNull()
  })
})

describe('validateField for a date range field', () => {
  const range = (required = false) => boundaryCast<FieldDef>({ type: 'dateRange', required, unique: false }, 'json')

  it('refuses an end before the start', () => {
    expect(validateField(range(), { from: 2_000, to: 1_000 })).toEqual({ key: 'validation.dateRangeOrder' })
    expect(validateField(range(true), { from: 2_000, to: 1_000 })).toEqual({ key: 'validation.dateRangeOrder' })
  })

  it('accepts an end equal to or after the start', () => {
    expect(validateField(range(), { from: 1_000, to: 1_000 })).toBeNull()
    expect(validateField(range(true), { from: 1_000, to: 2_000 })).toBeNull()
  })

  it('accepts an open start or an open end on an optional field', () => {
    expect(validateField(range(), { from: 1_000, to: null })).toBeNull()
    expect(validateField(range(), { from: null, to: 1_000 })).toBeNull()
    expect(validateField(range(), { from: null, to: null })).toBeNull()
    expect(validateField(range(), null)).toBeNull()
  })

  it('asks a required field for both ends', () => {
    expect(validateField(range(true), { from: null, to: null })).toEqual({ key: 'validation.required' })
    expect(validateField(range(true), null)).toEqual({ key: 'validation.required' })
    expect(validateField(range(true), { from: 1_000, to: null })).toEqual({ key: 'validation.dateRangeBothEnds' })
    expect(validateField(range(true), { from: null, to: 1_000 })).toEqual({ key: 'validation.dateRangeBothEnds' })
  })

  it('refuses the end of a time range before its start, also across midnight', () => {
    const hours = boundaryCast<FieldDef>(
      { type: 'dateRange', required: false, unique: false, options: { mode: 'time' } },
      'json',
    )
    expect(validateField(hours, { from: '09:00', to: '17:00' })).toBeNull()
    expect(validateField(hours, { from: '17:00', to: '17:00' })).toBeNull()
    expect(validateField(hours, { from: '22:00', to: '02:00' })).toEqual({ key: 'validation.dateRangeOrder' })
    expect(validateField(hours, { from: 1_000, to: null })).toEqual({ key: 'validation.invalidDateTime' })
  })

  it('refuses a value that is not a range', () => {
    expect(validateField(range(), 1_000)).toEqual({ key: 'validation.invalidDateTime' })
    expect(validateField(range(), { from: 'today', to: null })).toEqual({ key: 'validation.invalidDateTime' })
    expect(validateField(range(), { from: Number.NaN, to: null })).toEqual({ key: 'validation.invalidDateTime' })
  })
})

describe('validateField for the other field types', () => {
  const field = (type: string, options: Record<string, unknown> = {}, required = false) =>
    boundaryCast<FieldDef>({ type, required, unique: false, options }, 'json')
  const choice = (multiple: boolean, required = false) =>
    field('choice', { choices: [{ label: 'A', value: 'a' }], multiple }, required)

  const cases: [string, ValidationProblem | null][] = [
    ['required text', validateField(field('text', {}, true), '')],
    ['short text', validateField(field('text', { minLength: 3 }), 'ab')],
    ['long text', validateField(field('text', { maxLength: 3 }), 'abcd')],
    ['no number', validateField(field('number'), 'x')],
    ['too few rows', validateField(field('repeater', { fields: {}, min: 2 }), [{}])],
    ['fraction', validateField(field('number', { integer: true }), 1.5)],
    ['too many decimal places', validateField(field('number', { decimals: 2 }), 1.005)],
    ['below min', validateField(field('number', { min: 2 }), 1)],
    ['above max', validateField(field('number', { max: 2 }), 3)],
    ['link', validateField(field('link'), { type: 'external', url: 'kontakt' })],
    ['date', validateField(field('datetime', { precision: 'date' }), 'x')],
    ['nothing selected', validateField(choice(true, true), [])],
    ['unknown multiple choice', validateField(choice(true), ['z'])],
    ['unknown choice', validateField(choice(false), 'z')],
  ]

  it('names the parameters of a text, number and range problem', () => {
    expect(validateField(field('text', { minLength: 3 }), 'ab')).toEqual({
      key: 'validation.minLength',
      params: { min: 3 },
    })
    expect(validateField(field('text', { maxLength: 3 }), 'abcd')).toEqual({
      key: 'validation.overLength',
      params: { n: 4, max: 3 },
    })
    expect(validateField(field('number', { min: 2 }), 1)).toEqual({ key: 'validation.min', params: { min: 2 } })
    expect(validateField(field('number', { max: 2 }), 3)).toEqual({ key: 'validation.max', params: { max: 2 } })
    expect(validateField(field('number'), 'x')).toEqual({ key: 'validation.number' })
    expect(validateField(field('number', { integer: true }), 1.5)).toEqual({ key: 'validation.integer' })
  })

  it('counts characters as the server does, an emoji as one', () => {
    expect(validateField(field('text', { maxLength: 3 }), '👍👍👍')).toBeNull()
    expect(validateField(field('text', { maxLength: 3 }), '👍👍👍👍')).toEqual({
      key: 'validation.overLength',
      params: { n: 4, max: 3 },
    })
    expect(validateField(field('text', { minLength: 3 }), '👍👍')).toEqual({
      key: 'validation.minLength',
      params: { min: 3 },
    })
  })

  it('refuses more decimal places than the field takes, and takes a number that only looks inexact', () => {
    expect(validateField(field('number', { decimals: 2 }), 1.239)).toEqual({
      key: 'validation.decimals',
      params: { count: 2 },
    })
    expect(validateField(field('number', { decimals: 0 }), 1.5)).toEqual({ key: 'validation.integer' })
    for (const value of [0.07, 19.99, 1.5, 3, -4.25])
      expect(validateField(field('number', { decimals: 2 }), value)).toBeNull()
  })

  it('takes no bound that is no number the server could hold', () => {
    const numbers = field('number', { min: Number.NEGATIVE_INFINITY, max: Number.POSITIVE_INFINITY })
    for (const def of [numbers, field('number', { min: null, max: null })]) expect(validateField(def, 5)).toBeNull()
  })

  it('names every cause of a list: what is not offered first, then too few or too many', () => {
    const tones = field('choice', { choices: [{ label: 'A', value: 'a' }], multiple: true, min: 2, max: 3 })
    expect(fieldProblems(tones, ['z'])).toEqual([
      { key: 'validation.invalidSelections' },
      { key: 'validation.underChoices', params: { count: 1, min: 2 }, mayStayEmpty: true },
    ])
    expect(fieldProblems(tones, ['a', 'w', 'x', 'y'])).toEqual([
      { key: 'validation.invalidSelections' },
      { key: 'validation.overChoices', params: { n: 4, max: 3 } },
    ])
    expect(fieldProblems(tones, ['a', 'z'])).toEqual([{ key: 'validation.invalidSelections' }])
    expect(fieldProblems(tones, 'z')).toEqual([{ key: 'validation.invalidSelections' }])
    expect(fieldProblems(tones, ['a', 'a'])).toEqual([])
  })

  it('names the selection problems', () => {
    expect(validateField(choice(true, true), [])).toEqual({ key: 'validation.selectAtLeastOne' })
    expect(validateField(choice(true), ['z'])).toEqual({ key: 'validation.invalidSelections' })
    expect(validateField(choice(true), ['a', 3])).toEqual({ key: 'validation.invalidSelections' })
    expect(validateField(choice(false), 'z')).toEqual({ key: 'validation.invalidSelection' })
  })

  it.each([['a'], [3], [true], [{}], ['']])(
    'refuses %j in place of the list of a multiple choice, as the server does',
    (value) => {
      expect(validateField(choice(true), value)).toEqual({ key: 'validation.invalidSelections' })
      expect(validateField(choice(true, true), value)).toEqual({ key: 'validation.invalidSelections' })
    },
  )

  it.each([[''], [3], [true], [{}], [['a']], [[]]])(
    'refuses %j in place of the text of a choice, as the server does',
    (value) => {
      expect(validateField(choice(false), value)).toEqual({ key: 'validation.invalidSelection' })
    },
  )

  it.each(cases)('has the key of the %s problem in the English and the German catalog', (_name, problem) => {
    expect(problem).not.toBeNull()
    if (problem === null) return
    for (const key of validationKeys(problem)) {
      expect(catalogEntry('en', key)).toBeTypeOf('string')
      expect(catalogEntry('de', key)).toBeTypeOf('string')
    }
  })
})

describe('validateField for an empty required list', () => {
  const field = (type: string, extra: Record<string, unknown>, required = true) =>
    boundaryCast<FieldDef>({ type, required, unique: false, ...extra }, 'json')
  const lists: [string, FieldDef][] = [
    ['multiple media field', field('media', { options: { multiple: true } })],
    ['relation field with many', field('relation', { relation: { collection: 'pages', many: true } })],
    ['repeater', field('repeater', { options: { fields: {} } })],
  ]

  for (const [name, def] of lists) {
    it(`refuses an empty ${name} that is required, like a missing value`, () => {
      expect(validateField(def, [])).toEqual({ key: 'validation.required' })
      expect(validateField(def, null)).toEqual({ key: 'validation.required' })
      expect(validateField({ ...def, required: false }, [])).toBeNull()
    })
  }

  it('asks for at least one option of an empty required multiple choice, and accepts an optional one empty', () => {
    const choice = field('choice', { options: { multiple: true, choices: [{ value: 'a', label: 'A' }] } })
    expect(validateField(choice, [])).toEqual({ key: 'validation.selectAtLeastOne' })
    expect(validateField(choice, undefined)).toEqual({ key: 'validation.selectAtLeastOne' })
    expect(validateField({ ...choice, required: false }, [])).toBeNull()
  })
})

describe('validateField for an address', () => {
  const field = { type: 'slug' } as const

  it('accepts an address at the bound', () => {
    expect(validateField(field, 'a'.repeat(255))).toBeNull()
  })

  it('names the bound of a longer one', () => {
    expect(validateField(field, 'a'.repeat(256), { entryField: true })).toEqual({
      key: 'validation.addressTooLong',
      params: { max: 255 },
    })
  })
})

describe('the bound of an address', () => {
  it('is a rule of the entry, not of a slug field in a block or a row', () => {
    expect(validateField({ type: 'slug' }, 'a'.repeat(256))).toBeNull()
  })
})
