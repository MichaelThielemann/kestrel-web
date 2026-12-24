import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { followRowErrors, nestedRowErrorsOf, rowFieldErrors, rowMessage, scalarErrorsOf, schemaRowErrorsOf, type RowErrorMap, rowProblems } from './row-errors'
import { answeredFailure } from '../actions/__fixtures__/error-answers'

const t = catalogTranslate('en')

const rowsOf = (target: string, ...problems: [string, string][]) =>
  schemaRowErrorsOf(t, 'en', { message: 'refused', step: `validate.check:${target}`, details: { problems: problems.map(([path, message]) => ({ path, message })) } }, target)?.rows

describe('schema row errors from problems', () => {
  it('moves a missing required property onto that field', () => {
    expect(rowsOf('sections.blocks', ['/1', "must have required property 'kind'"])).toEqual({ 1: { fields: { kind: 'This field is required.' } } })
  })

  it('maps a scalar field error one level deep', () => {
    expect(rowsOf('sections.blocks', ['/0/heading', 'must NOT have fewer than 1 characters'])).toEqual({ 0: { fields: { heading: 'Must be at least 1 characters.' } } })
  })

  it('maps an arbitrarily nested repeater-in-repeater field error', () => {
    expect(rowsOf('sections.blocks', ['/2/items/0/label', 'must NOT have fewer than 1 characters'])).toEqual({
      2: { fields: { items: { rows: { 0: { fields: { label: 'Must be at least 1 characters.' } } } } } },
    })
  })

  it('merges multiple problems across rows and nesting levels', () => {
    expect(rowsOf('sections.blocks', ['/0/heading', 'must NOT have fewer than 1 characters'], ['/0/items/1/label', 'must NOT have fewer than 1 characters'], ['/3', "must have required property 'kind'"])).toEqual({
      0: {
        fields: {
          heading: 'Must be at least 1 characters.',
          items: { rows: { 1: { fields: { label: 'Must be at least 1 characters.' } } } },
        },
      },
      3: { fields: { kind: 'This field is required.' } },
    })
  })

  it('supports three levels of repeater nesting', () => {
    expect(rowsOf('a.b', ['/0/kids/1/grandkids/2/name', 'must NOT have fewer than 1 characters'])).toEqual({
      0: {
        fields: {
          kids: {
            rows: {
              1: { fields: { grandkids: { rows: { 2: { fields: { name: 'Must be at least 1 characters.' } } } } } },
            },
          },
        },
      },
    })
  })
})

describe('row error accessors', () => {
  it('rowMessage reads a plain string row entry', () => {
    expect(rowMessage('boom')).toBe('boom')
  })

  it('rowMessage reads the message of an object row entry', () => {
    expect(rowMessage({ message: 'boom' })).toBe('boom')
  })

  it('rowMessage returns null when there is no own message, even with nested field errors', () => {
    expect(rowMessage({ fields: { heading: 'bad' } })).toBeNull()
  })

  it('rowFieldErrors is undefined for a plain string row entry', () => {
    expect(rowFieldErrors('boom')).toBeUndefined()
  })

  it('scalarErrorsOf collects plain-string and object field errors', () => {
    const fields = { heading: 'bad', items: { rows: { 0: 'nested' } } }
    expect(scalarErrorsOf(fields)).toEqual({ heading: 'bad' })
  })

  it('nestedRowErrorsOf collects only fields carrying nested rows', () => {
    const fields = { heading: 'bad', items: { rows: { 0: 'nested' } } }
    expect(nestedRowErrorsOf(fields)).toEqual({ items: { 0: 'nested' } })
  })
})

describe('schemaRowErrorsOf', () => {
  const rows = { 0: { fields: { label: 'Must be at least 1 characters.' } }, 2: { fields: { children: { rows: { 0: { fields: { label: 'This field is required.' } } } } } } }

  it('reads the rows of a booted kestrel\'s answer from its problems and nothing from its message', () => {
    const failure = answeredFailure('navigationRows')
    expect(schemaRowErrorsOf(t, 'en', { ...failure, message: 'refused' }, 'settings.navigation')).toEqual({ rows, unplaced: [] })
    expect(schemaRowErrorsOf(t, 'en', { message: failure.message }, 'settings.navigation')).toBeNull()
  })

  it('reads nothing from problems another step sent, and keeps a problem of the whole list apart', () => {
    expect(schemaRowErrorsOf(t, 'en', { message: 'refused', step: 'validate.check:settings.other', details: { problems: [{ path: '/0/label', message: 'must be string' }] } }, 'settings.navigation')).toBeNull()
    expect(schemaRowErrorsOf(t, 'en', { message: 'refused', step: 'validate.check:settings.navigation', details: { problems: [{ path: '/0/label', message: 'must be string' }, { path: '/', message: 'must NOT have more than 3 items' }] } }, 'settings.navigation'))
      .toEqual({ rows: { 0: { fields: { label: 'This field is required.' } } }, unplaced: ['/ must NOT have more than 3 items'] })
  })
})

describe('row errors that follow their rows', () => {
  const before = [{ from: '/a', to: '' }, { from: '/b', to: '' }, { from: '/c', to: '/d' }]
  const marked = () => ({ 0: { fields: { to: 'Empty.' } }, 1: { fields: { to: 'Empty.' } } })
  const follow = (after: unknown[], errors: RowErrorMap = marked()) => {
    followRowErrors(errors, before, after)
    return errors
  }

  it('keeps the other marks when one row is corrected', () => {
    expect(follow([{ from: '/a', to: '/x' }, before[1], before[2]])).toEqual({ 1: { fields: { to: 'Empty.' } } })
  })

  it('keeps the mark of a field the edit left alone', () => {
    expect(follow([{ from: '/z', to: '' }, before[1], before[2]])).toEqual(marked())
  })

  it('moves a mark with its row', () => {
    expect(follow([before[2], before[0], before[1]])).toEqual({ 1: { fields: { to: 'Empty.' } }, 2: { fields: { to: 'Empty.' } } })
  })

  it('drops the mark of a removed row and shifts the rest', () => {
    expect(follow([before[1], before[2]])).toEqual({ 0: { fields: { to: 'Empty.' } } })
  })

  it('follows the rows of a list inside a row', () => {
    const inner = [{ title: '' }, { title: '' }]
    const errors: RowErrorMap = { 0: { fields: { links: { rows: { 0: { fields: { title: 'Empty.' } }, 1: { fields: { title: 'Empty.' } } } } } } }
    followRowErrors(errors, [{ links: inner }], [{ links: [{ title: 'x' }, inner[1]] }])

    expect(errors).toEqual({ 0: { fields: { links: { rows: { 1: { fields: { title: 'Empty.' } } } } } } })
  })
})

describe('rowProblems', () => {
  it('lists every marked row and row field by its JSON Pointer with its cause, lists inside a row included', () => {
    expect(rowProblems('/rules', {
      5: { fields: { from: 'empty', items: { message: 'too few', rows: { 2: { fields: { label: 'too long' } } } } } },
      1: 'refused',
      3: { message: 'twice', fields: {} },
    })).toEqual([
      { pointer: '/rules/1', cause: 'refused' },
      { pointer: '/rules/3', cause: 'twice' },
      { pointer: '/rules/5/from', cause: 'empty' },
      { pointer: '/rules/5/items', cause: 'too few' },
      { pointer: '/rules/5/items/2/label', cause: 'too long' },
    ])
  })
})
