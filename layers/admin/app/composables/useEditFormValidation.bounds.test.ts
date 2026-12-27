import { computed, reactive, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { blockScopeKey, useEditFormValidation } from './useEditFormValidation'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { boundaryCast } from '#kestrel/cast'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { rowProblems } from '../utils/row-errors'

vi.mock('#kestrel/consumer-admin-i18n', () => ({ default: {} }))
vi.mock('#kestrel/field-types', () => ({ default: {} }))
const blocks = vi.hoisted(() => ({ definitions: [] as unknown[] }))
vi.mock('#kestrel/blocks', () => ({ blockDefinitions: [] }))
vi.mock('#kestrel-admin/composables/useBlocks', () => ({
  useBlocks: () => ({ blocks: { value: blocks.definitions } }),
}))
vi.mock('#kestrel/block-images', () => ({ blockImages: {} }))

const field = (type: string, extra: Record<string, unknown> = {}) =>
  boundaryCast<SerializedField>({ type, required: false, unique: false, ...extra }, 'json')
const members = {
  title: field('text', { label: 'Title', options: { minLength: 3, maxLength: 5 } }),
  price: field('number', { label: 'Price', options: { decimals: 2 } }),
}
const rows = field('repeater', { label: 'Rows', options: { min: 2, max: 3, fields: members } })
const code = field('text', { label: 'Code', options: { minLength: 3, maxLength: 5 } })
const size = field('choice', { label: 'Size', options: { choices: [{ label: 'Small', value: 's' }] } })
const aside = field('text', { label: 'Aside', options: { maxLength: 5 }, condition: { field: 'size', is: 's' } })
const tones = field('choice', {
  label: 'Tones',
  options: {
    choices: [
      { label: 'A', value: 'a' },
      { label: 'B', value: 'b' },
    ],
    multiple: true,
    min: 2,
  },
})
const count = field('number', { label: 'Count', options: { min: 10, max: 20 } })

const SHORT = 'Must be at least 3 characters.'
const PLACES = 'Must have at most 2 decimal places.'
const LARGE = 'Must be at most 20.'
const FEW = 'This list holds 1 row, fewer than the 2 required.'
const FEW_FIX = '\nFix: Add more rows or delete all rows.'
const LONG_FIX = '\nFix: Shorten the text.'
const NOT_OFFERED = 'The chosen value is not one of the options.\nFix: Choose one of the options.'

function open(stored: Record<string, unknown>) {
  const saved = ref<Record<string, unknown>>(structuredClone(stored))
  const values = reactive<Record<string, unknown>>(structuredClone(stored))
  const written = () =>
    Object.keys(values).filter((name) => JSON.stringify(values[name]) !== JSON.stringify(saved.value[name]))
  const validation = useEditFormValidation({
    fields: ref({ code, count, size, tones, aside, rows, body: field('json') }),
    values,
    blocksField: computed(() => 'body'),
    t: catalogTranslate('en'),
    lang: () => 'en',
    written,
    saved: () => saved.value,
  })
  const places = () =>
    validation.limitPlaces.value.map(({ where, pointer, kind, blocking, message }) => ({
      where,
      pointer,
      kind,
      blocking,
      message,
    }))
  const rowMarks = () => Object.entries(validation.rowErrors).flatMap(([name, marks]) => rowProblems(`/${name}`, marks))
  return { values, validation, places, rowMarks }
}

const twoRows = (first: Record<string, unknown>, second: Record<string, unknown> = { title: 'abcd' }) => [first, second]
const inBlock = (props: Record<string, unknown>) => [{ id: 'b1', type: 'box', props }]

beforeEach(() => {
  blocks.definitions = [
    { name: 'box', label: 'Box', fields: { code, rows, tones, note: field('text', { label: 'Note' }) } },
  ]
})

describe('the bounds of stored values', () => {
  it('names every value outside a bound with its place, of the document, of its rows and of its blocks', () => {
    const { places } = open({
      code: 'ab',
      count: 25,
      rows: twoRows({ title: 'ab', price: 1.234 }),
      body: inBlock({ code: 'ab', rows: [{ title: 'too long' }] }),
    })
    expect(places()).toEqual([
      { where: 'Code', pointer: '/code', kind: 'bound', blocking: false, message: SHORT },
      { where: 'Count', pointer: '/count', kind: 'bound', blocking: false, message: LARGE },
      { where: 'Rows › Row 1 › Title', pointer: '/rows/0/title', kind: 'bound', blocking: false, message: SHORT },
      { where: 'Rows › Row 1 › Price', pointer: '/rows/0/price', kind: 'bound', blocking: false, message: PLACES },
      {
        where: 'Box (position 1) › Code',
        pointer: '/body/0/props/code',
        kind: 'bound',
        blocking: false,
        message: SHORT,
      },
      {
        where: 'Box (position 1) › Rows',
        pointer: '/body/0/props/rows',
        kind: 'bound',
        blocking: false,
        message: FEW + FEW_FIX,
      },
      {
        where: 'Box (position 1) › Rows › Row 1 › Title',
        pointer: '/body/0/props/rows/0/title',
        kind: 'length',
        blocking: false,
        message: 'This text has 8 characters, more than the 5 allowed.' + LONG_FIX,
      },
    ])
  })

  it('says it at the field as well, without an error', () => {
    const { validation, rowMarks } = open({
      code: 'ab',
      rows: twoRows({ title: 'ab' }),
      body: inBlock({ code: 'ab', rows: [{ title: 'ab' }] }),
    })
    expect(validation.gaps.value).toEqual({ code: SHORT })
    expect(rowProblems('/rows', validation.quiet.value.rows.rows ?? {})).toEqual([
      { pointer: '/rows/0/title', cause: SHORT },
    ])
    expect(validation.quiet.value.blocks.get('b1')).toEqual([
      { field: 'code', message: SHORT },
      { field: 'rows', message: FEW + FEW_FIX },
      { field: 'rows', message: SHORT, path: ['0', 'title'] },
    ])
    expect(validation.errors).toEqual({})
    expect(rowMarks()).toEqual([])
  })

  it('makes them errors only in a write that carries them, and leaves the others a warning', () => {
    const { values, validation, places, rowMarks } = open({
      code: 'ab',
      rows: twoRows({ title: 'ab' }),
      body: inBlock({ code: 'ab', note: 'a' }),
    })
    values.count = 15
    expect(validation.validateAll()).toBe(true)
    expect(validation.validateBlocksClientSide()).toBe(true)

    values.rows = twoRows({ title: 'ab' }, { title: 'abc' })
    values.body = inBlock({ code: 'ab', note: 'b' })
    expect(
      places()
        .filter((place) => place.blocking)
        .map((place) => place.pointer),
    ).toEqual(['/rows/0/title', '/body/0/props/code'])
    expect(validation.validateAll()).toBe(false)
    expect(validation.validateBlocksClientSide()).toBe(false)
    expect(validation.errors.code).toBe('')
    expect(validation.gaps.value).toEqual({ code: SHORT })
    expect(rowMarks()).toEqual([{ pointer: '/rows/0/title', cause: SHORT }])
    expect(validation.blockErrors.value.get('b1')).toEqual([{ field: 'code', message: SHORT }])
  })

  it('keeps naming a value in a row that moved, and none that an editor is entering', () => {
    const { values, places } = open({ rows: twoRows({ title: 'ab' }) })
    values.rows = [{ title: 'abcd' }, { title: 'x' }, { title: 'ab' }]
    expect(places().map((place) => place.pointer)).toEqual(['/rows/2/title'])
  })

  it('names a value whose field is hidden, with the field to change first and the place that leads there', () => {
    const { validation } = open({ size: null, aside: 'too long' })
    expect(validation.limitPlaces.value).toEqual([
      expect.objectContaining({ place: '/aside', pointer: '/size', hiddenBy: ['Size'], kind: 'length' }),
    ])
  })
})

describe('a value an editor enters', () => {
  it('is called too small once the editor is done with the field, and follows it from then on', () => {
    const { values, validation, places } = open({ code: '', count: 15 })
    values.count = 1
    validation.leaveField('code')
    expect(places()).toEqual([])
    validation.leaveField('count')
    expect(places()).toEqual([
      { where: 'Count', pointer: '/count', kind: 'bound', blocking: true, message: 'Must be at least 10.' },
    ])
    expect(validation.gaps.value).toEqual({ count: 'Must be at least 10.' })
    values.count = 2
    expect(places()).toHaveLength(1)
    values.count = 12
    expect(places()).toEqual([])
  })

  it('is not called too small in a new row that stands where the editor left another one', () => {
    const { values, validation, places } = open({ rows: twoRows({ title: 'abc' }) })
    const [, second] = twoRows({})
    validation.rowMemory.set('rows/rows', { rows: [{ title: 'ab' }, second!], keys: [0, 1], next: 2, open: [] })
    values.rows = [{ title: 'ab' }, second]
    validation.leaveField('rows')
    expect(places().map((place) => place.pointer)).toEqual(['/rows/0/title'])
    values.rows = [{ title: 'x' }, { title: 'ab' }, second]
    expect(places().map((place) => place.pointer)).toEqual(['/rows/1/title'])
  })

  it('is called too large at once', () => {
    const { values, validation, places } = open({ count: 15 })
    values.count = 21
    expect(validation.gaps.value).toEqual({ count: LARGE })
    expect(places().map((place) => place.pointer)).toEqual(['/count'])
  })

  it('is no error before a save was refused, in the document, in a row and in a block', () => {
    const { values, validation, places, rowMarks } = open({ count: 15, rows: [], body: inBlock({ note: 'a' }) })
    values.count = 21
    values.code = 'far too long'
    values.rows = [{ title: 'ab' }]
    values.body = inBlock({ note: 'a', code: 'ab', rows: [{ title: 'ab' }] })
    for (const name of ['count', 'code', 'rows']) {
      validation.validateOne(name)
      validation.leaveField(name)
    }
    validation.leaveField('code', 'b1')
    validation.leaveField('rows', 'b1')
    expect(Object.values(validation.errors).filter(Boolean)).toEqual([])
    expect(rowMarks()).toEqual([])
    expect(validation.blockErrors.value.size).toBe(0)
    expect(places().map((place) => place.pointer)).toEqual([
      '/code',
      '/count',
      '/rows',
      '/rows/0/title',
      '/body/0/props/code',
      '/body/0/props/rows',
      '/body/0/props/rows/0/title',
    ])
  })

  it('stays an error after a refused save until it is corrected, and is a warning again when it is back at the stored one', () => {
    const { values, validation } = open({ count: 25 })
    values.count = 26
    expect(validation.validateAll()).toBe(false)
    expect(validation.errors.count).toBe(LARGE)
    values.count = 27
    validation.validateOne('count')
    expect(validation.errors.count).toBe(LARGE)
    values.count = 25
    validation.validateOne('count')
    expect(validation.errors.count).toBe('')
    expect(validation.gaps.value).toEqual({ count: LARGE })
  })

  it('keeps the mark of a refused value in a block while another one is edited', () => {
    const { values, validation } = open({ body: inBlock({ note: 'a' }) })
    values.body = inBlock({ note: 'a', code: 'ab' })
    expect(validation.validateBlocksClientSide()).toBe(false)
    const markRefused = validation.holdRefused()
    values.body = inBlock({ note: 'b', code: 'ab' })
    validation.blockErrors.value = new Map()
    markRefused()
    expect(validation.blockErrors.value.get('b1')).toEqual([{ field: 'code', message: SHORT }])
  })
})

describe('a save', () => {
  it('refuses in a row what it refuses in a block', () => {
    const { values, validation, rowMarks } = open({ rows: [], body: inBlock({}) })
    values.rows = twoRows({ title: 'ab', price: 1.234 })
    values.body = inBlock({ rows: twoRows({ title: 'ab', price: 1.234 }) })
    expect(validation.validateAll()).toBe(false)
    expect(validation.validateBlocksClientSide()).toBe(false)
    expect(rowMarks()).toEqual([
      { pointer: '/rows/0/title', cause: SHORT },
      { pointer: '/rows/0/price', cause: PLACES },
    ])
    expect(validation.blockErrors.value.get('b1')).toEqual([
      { field: 'rows', message: SHORT, path: ['0', 'title'] },
      { field: 'rows', message: PLACES, path: ['0', 'price'] },
    ])
    expect(validation.refusedGaps()).toEqual([])
  })

  it('refuses a text and a list above the maximum at their place, twice with the same marks', () => {
    const { values, validation, rowMarks } = open({ rows: twoRows({ title: 'abc' }) })
    values.rows = [{ title: 'abcdef' }, { title: 'abc' }, { title: 'abc' }, { title: 'abc' }]
    for (let round = 0; round < 2; round += 1) {
      expect(validation.validateAll()).toBe(false)
      expect(validation.errors.rows).toBe('This list holds 4 rows, more than the 3 allowed.\nFix: Delete rows.')
      expect(rowMarks()).toEqual([
        { pointer: '/rows/0/title', cause: `This text has 6 characters, more than the 5 allowed.${LONG_FIX}` },
      ])
    }
  })

  it('refuses a value of a hidden field, which the server judges as well', () => {
    const { values, validation } = open({ size: 's', aside: '' })
    values.aside = 'too long'
    values.size = null
    expect(validation.validateAll()).toBe(false)
    const said = `This text has 8 characters, more than the 5 allowed.${LONG_FIX}`
    expect(validation.errors.aside).toBe(said)
    validation.validateOne('aside')
    expect(validation.errors.aside).toBe(said)
    values.aside = 'fits'
    validation.validateOne('aside')
    expect(validation.errors.aside).toBe('')
  })

  it('refuses a stored choice whose option is gone only in a write that carries it, in a field as in a row', () => {
    const { values, validation } = open({ size: 'xl', code: 'abc' })
    values.code = 'abcd'
    expect(validation.validateAll()).toBe(true)
    values.size = 'xxl'
    expect(validation.validateAll()).toBe(false)
    expect(validation.errors.size).toBe(NOT_OFFERED)
  })

  it('names both causes of a list that holds a gone option and too few of them, until each is corrected', () => {
    const { values, validation } = open({ body: inBlock({}) })
    values.tones = ['x']
    values.body = inBlock({ tones: ['x'] })
    const both =
      'At least one chosen value is not one of the options. 1 option is chosen, fewer than the 2 required.' +
      '\nFix: Remove every value with a warning triangle (“No longer available”).\nFix: Choose more options or empty the field.'
    expect([validation.validateAll(), validation.validateBlocksClientSide()]).toEqual([false, false])
    expect(validation.errors.tones).toBe(both)
    expect(validation.blockErrors.value.get('b1')).toEqual([{ field: 'tones', message: both }])

    const markRefused = validation.holdRefused()
    values.tones = ['a']
    values.body = inBlock({ tones: ['a', 'x'] })
    validation.blockErrors.value = new Map()
    validation.validateOne('tones')
    markRefused()
    expect(validation.errors.tones).toBe(
      '1 option is chosen, fewer than the 2 required.\nFix: Choose more options or empty the field.',
    )
    expect(validation.blockErrors.value.get('b1')?.map(({ message }) => message)).toEqual([
      expect.stringMatching(/^At least one chosen value is not one of the options\.\nFix: [^\n]+$/),
    ])
  })

  it('names an unreadable number once, and not the value behind it as well', () => {
    const { values, validation, rowMarks } = open({})
    values.rows = twoRows({ title: 'abc', price: 1.234 })
    values.body = inBlock({ rows: twoRows({ title: 'abc', price: 1.234 }) })
    for (const scope of ['', blockScopeKey('b1')]) {
      const list = `${scope}/rows`
      const [block] = boundaryCast<{ props: Record<string, unknown> }[]>(values.body, 'json')
      const rows = boundaryCast<Record<string, unknown>[]>(scope ? block?.props.rows : values.rows, 'json')
      validation.rowMemory.set(list, { rows, keys: [1, 2], next: 3, open: [] })
      validation.markInvalid(
        scope || 'rows',
        Symbol('held'),
        true,
        'Price',
        'Not a readable number.',
        `${list}#1/price`,
      )
    }
    validation.leaveField('rows')
    expect(validation.validateAll()).toBe(false)
    expect(validation.validateBlocksClientSide()).toBe(false)
    expect(rowMarks()).toEqual([])
    expect(validation.heldPlaces()).toEqual([{ pointer: '/rows/0/price', cause: 'Not a readable number.' }])
    expect(validation.blockErrors.value.get('b1')).toEqual([
      { field: 'rows', message: 'Not a readable number.', path: ['0', 'price'] },
    ])
  })
})
