import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { registerFieldEmpty } from './field-empty'
import { emptiedValues, storedValues } from './stored-values'

const field = (type: string, rest: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  localized: false,
  ...rest,
})
const choices = (...values: string[]) => ({ choices: values.map((value) => ({ value, label: value })) })

beforeEach(() => registerFieldEmpty('swatch', () => '#2266cc'))
afterEach(() => registerFieldEmpty('swatch', () => null))

describe('emptiedValues', () => {
  it('holds the empty value of the type, and null where a new entry starts with a value', () => {
    expect(
      emptiedValues({
        title: field('text', { default: 'News' }),
        rows: field('repeater', { default: [{ title: 'News' }] }),
        period: field('dateRange', { default: { from: 1, to: 2 } }),
        tags: field('choice', { default: ['a'], options: { multiple: true, ...choices('a', 'b') } }),
        level: field('choice', { required: true, options: choices('low', 'high') }),
        mounts: field('mounts', { required: true, default: {} }),
        done: field('boolean'),
        accent: field('swatch'),
        layout: field('text', { default: 'wide' }),
      }),
    ).toEqual({
      title: '',
      rows: [],
      period: { from: null, to: null },
      tags: [],
      level: null,
      mounts: {},
      done: null,
      accent: null,
      layout: null,
    })
  })

  it("keeps the start value of the workflow's field", () => {
    const fields = { status: field('choice', { required: true, options: choices('draft', 'published') }) }
    expect(emptiedValues(fields, 'status')).toEqual({ status: 'draft' })
    expect(emptiedValues(fields)).toEqual({ status: null })
  })
})

describe('storedValues', () => {
  const fields = {
    name: field('text'),
    since: field('number', { default: 1 }),
    tone: field('choice', { localized: true, default: 'calm', options: choices('calm', 'loud') }),
    teaser: field('text', { localized: true, default: 'News' }),
  }
  const read = (source: Record<string, unknown> | null, locale = 'de') =>
    storedValues(source, { fields, locale, primaryLocale: 'de' })
  const nothing = { name: 'Ada', since: null, tone: null, teaser: null }

  it('fills the defaults in for a new entry and for a field the source does not have', () => {
    expect(read(null)).toEqual({ name: '', since: 1, tone: 'calm', teaser: 'News' })
    expect(read({ name: 'Ada', since: null })).toEqual({ name: 'Ada', since: null, tone: 'calm', teaser: 'News' })
  })

  it('fills the localized defaults in for a language that holds nothing beside a translated one', () => {
    expect(read({ ...nothing, _translations: { de: true, en: false } }, 'en')).toEqual({
      name: 'Ada',
      since: null,
      tone: 'calm',
      teaser: 'News',
    })
    expect(read({ ...nothing, _translations: { de: false, en: true } })).toEqual({
      name: 'Ada',
      since: null,
      tone: 'calm',
      teaser: 'News',
    })
  })

  it('reads a language that holds something as stored, even while it does not count as translated', () => {
    expect(read({ ...nothing, teaser: 'Hello', _translations: { de: true, en: false } }, 'en')).toEqual({
      name: 'Ada',
      since: null,
      tone: null,
      teaser: 'Hello',
    })
  })

  it('reads a language the server counts as translated as stored, though every localized field is empty', () => {
    expect(read({ ...nothing, _translations: { de: true, en: true } }, 'en')).toEqual({
      name: 'Ada',
      since: null,
      tone: null,
      teaser: '',
    })
  })

  it('reads a language that holds a status alone as never stored, and keeps that status', () => {
    const withStatus = { ...fields, status: field('choice', { localized: true, options: choices('draft', 'ready') }) }
    const source = { ...nothing, status: 'ready', _translations: { de: true, en: false } }
    expect(
      storedValues(source, { fields: withStatus, locale: 'en', primaryLocale: 'de', statusField: 'status' }),
    ).toEqual({ name: 'Ada', since: null, tone: 'calm', teaser: 'News', status: 'ready' })
  })

  it('reads an entry without any localized value as stored in the primary language', () => {
    const untranslated = { ...nothing, _translations: { de: false, en: false } }
    expect(read(untranslated)).toEqual({ name: 'Ada', since: null, tone: null, teaser: '' })
    expect(read(untranslated, 'en')).toEqual({ name: 'Ada', since: null, tone: 'calm', teaser: 'News' })
  })

  it('reads a source that names no languages, such as a version, as stored', () => {
    expect(read(nothing, 'en')).toEqual({ name: 'Ada', since: null, tone: null, teaser: '' })
  })
})
