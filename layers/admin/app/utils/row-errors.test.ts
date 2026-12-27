import { describe, expect, it } from 'vitest'
import { catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import {
  followRowErrors,
  nestedRowErrorsOf,
  rowFieldErrors,
  rowMessage,
  scalarErrorsOf,
  schemaRowErrorsOf,
  type RowErrorMap,
  rowProblems,
} from './row-errors'
import { humanizeSchemaMessage } from './schema-messages'
import { answeredFailure } from '../actions/__fixtures__/error-answers'

const t = catalogTranslate('en')

const rowsOf = (target: string, ...problems: [string, string][]) =>
  schemaRowErrorsOf(
    t,
    'en',
    {
      message: 'refused',
      step: `validate.check:${target}`,
      details: { problems: problems.map(([path, message]) => ({ path, message })) },
    },
    target,
  )?.rows

describe('schema row errors from problems', () => {
  it('moves a missing required property onto that field', () => {
    expect(rowsOf('sections.blocks', ['/1', "must have required property 'kind'"])).toEqual({
      1: { fields: { kind: 'This field is required.' } },
    })
  })

  it('maps a scalar field error one level deep', () => {
    expect(rowsOf('sections.blocks', ['/0/heading', 'must NOT have fewer than 1 characters'])).toEqual({
      0: { fields: { heading: 'This field is required.' } },
    })
  })

  it('maps an arbitrarily nested repeater-in-repeater field error', () => {
    expect(rowsOf('sections.blocks', ['/2/items/0/label', 'must NOT have fewer than 1 characters'])).toEqual({
      2: { fields: { items: { rows: { 0: { fields: { label: 'This field is required.' } } } } } },
    })
  })

  it('merges multiple problems across rows and nesting levels', () => {
    expect(
      rowsOf(
        'sections.blocks',
        ['/0/heading', 'must NOT have fewer than 1 characters'],
        ['/0/items/1/label', 'must NOT have fewer than 1 characters'],
        ['/3', "must have required property 'kind'"],
      ),
    ).toEqual({
      0: {
        fields: {
          heading: 'This field is required.',
          items: { rows: { 1: { fields: { label: 'This field is required.' } } } },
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
              1: { fields: { grandkids: { rows: { 2: { fields: { name: 'This field is required.' } } } } } },
            },
          },
        },
      },
    })
  })
})

describe('two refusals of one field of a row', () => {
  const wrongFormat = t('validation.invalidFormat')
  const tooLongText = t('validation.maxLength', { max: 12 })
  const tooManyText = humanizeSchemaMessage(t, 'en', 'must NOT have more than 2 items')
  const tooMany = ['/2/steps', 'must NOT have more than 2 items'] as [string, string]
  const tooLong = ['/2/steps/0/title', 'must NOT have more than 12 characters'] as [string, string]
  const steps = { 2: { fields: { steps: { message: tooManyText, rows: { 0: { fields: { title: tooLongText } } } } } } }

  it('keeps what is wrong with a list beside what is wrong in its rows, whichever comes first', () => {
    expect(rowsOf('pages.links', tooMany, tooLong)).toEqual(steps)
    expect(rowsOf('pages.links', tooLong, tooMany)).toEqual(steps)
    expect(rowProblems('/links', rowsOf('pages.links', tooMany, tooLong) ?? {})).toEqual([
      { pointer: '/links/2/steps', cause: tooManyText },
      { pointer: '/links/2/steps/0/title', cause: tooLongText },
    ])
  })

  it('says both causes where two parts of one value are refused, and one cause once', () => {
    const at = (...problems: [string, string][]) =>
      schemaRowErrorsOf(
        t,
        'en',
        {
          message: 'refused',
          step: 'validate.check:pages.links',
          details: { problems: problems.map(([path, message]) => ({ path, message })) },
        },
        'pages.links',
        (segments) => segments.slice(0, 2),
      )?.rows
    expect(
      at(['/0/link/url', 'must match pattern "^/"'], ['/0/link/label', 'must NOT have more than 12 characters']),
    ).toEqual({ 0: { fields: { link: `${wrongFormat} ${tooLongText}` } } })
    expect(at(['/0/link/url', 'must match pattern "^/"'], ['/0/link/label', 'must match pattern "^a"'])).toEqual({
      0: { fields: { link: wrongFormat } },
    })
    expect(at(['/0', 'must match pattern "^/"'], ['/0', 'must NOT have more than 12 characters'])).toEqual({
      0: { message: `${wrongFormat} ${tooLongText}` },
    })
  })

  it('drops what was wrong with a list once its rows change, and keeps the rows that did not', () => {
    const errors = structuredClone(steps)
    const row = (titles: string[]) => ({ steps: titles.map((title) => ({ title })) })
    followRowErrors(
      errors,
      [{}, {}, row(['Longer than allowed', 'b', 'c'])],
      [{}, {}, row(['Longer than allowed', 'b'])],
    )
    expect(errors).toEqual({ 2: { fields: { steps: { rows: { 0: { fields: { title: tooLongText } } } } } } })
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
  const rows = {
    0: { fields: { label: 'This field is required.' } },
    2: { fields: { children: { rows: { 0: { fields: { label: 'This field is required.' } } } } } },
  }

  it("reads the rows of a booted kestrel's answer from its problems and nothing from its message", () => {
    const failure = answeredFailure('navigationRows')
    expect(schemaRowErrorsOf(t, 'en', { ...failure, message: 'refused' }, 'settings.navigation')).toEqual({
      rows,
      unplaced: [],
    })
    expect(schemaRowErrorsOf(t, 'en', { message: failure.message }, 'settings.navigation')).toBeNull()
  })

  it('reads nothing from problems another step sent, and keeps a problem of the whole list apart', () => {
    expect(
      schemaRowErrorsOf(
        t,
        'en',
        {
          message: 'refused',
          step: 'validate.check:settings.other',
          details: { problems: [{ path: '/0/label', message: 'must be string' }] },
        },
        'settings.navigation',
      ),
    ).toBeNull()
    expect(
      schemaRowErrorsOf(
        t,
        'en',
        {
          message: 'refused',
          step: 'validate.check:settings.navigation',
          details: {
            problems: [
              { path: '/0/label', message: 'must be string' },
              { path: '/', message: 'must NOT have more than 3 items' },
            ],
          },
        },
        'settings.navigation',
      ),
    ).toEqual({
      rows: { 0: { fields: { label: 'This field is required.' } } },
      unplaced: ['/ must NOT have more than 3 items'],
    })
  })
})

describe('row errors that follow their rows', () => {
  const before = [
    { from: '/a', to: '' },
    { from: '/b', to: '' },
    { from: '/c', to: '/d' },
  ]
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
    expect(follow([before[2], before[0], before[1]])).toEqual({
      1: { fields: { to: 'Empty.' } },
      2: { fields: { to: 'Empty.' } },
    })
  })

  it('drops the mark of a removed row and shifts the rest', () => {
    expect(follow([before[1], before[2]])).toEqual({ 0: { fields: { to: 'Empty.' } } })
  })

  it('follows the rows of a list inside a row', () => {
    const inner = [{ title: '' }, { title: '' }]
    const errors: RowErrorMap = {
      0: { fields: { links: { rows: { 0: { fields: { title: 'Empty.' } }, 1: { fields: { title: 'Empty.' } } } } } },
    }
    followRowErrors(errors, [{ links: inner }], [{ links: [{ title: 'x' }, inner[1]] }])

    expect(errors).toEqual({ 0: { fields: { links: { rows: { 1: { fields: { title: 'Empty.' } } } } } } })
  })
})

describe('rowProblems', () => {
  it('lists every marked row and row field by its JSON Pointer with its cause, lists inside a row included', () => {
    expect(
      rowProblems('/rules', {
        5: { fields: { from: 'empty', items: { message: 'too few', rows: { 2: { fields: { label: 'too long' } } } } } },
        1: 'refused',
        3: { message: 'twice', fields: {} },
      }),
    ).toEqual([
      { pointer: '/rules/1', cause: 'refused' },
      { pointer: '/rules/3', cause: 'twice' },
      { pointer: '/rules/5/from', cause: 'empty' },
      { pointer: '/rules/5/items', cause: 'too few' },
      { pointer: '/rules/5/items/2/label', cause: 'too long' },
    ])
  })
})
