import { describe, it, expect } from 'vitest'
import { catalogEntry, catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { humanizeSchemaMessage, humanizeSchemaProblem, schemaMessageProblem } from './schema-messages'
import { validationKeys } from './validation-text'
import { answeredFailure } from '../actions/__fixtures__/error-answers'

const t = catalogTranslate('en')
const tGerman = catalogTranslate('de')

const KNOWN = [
  "must have required property 'x'",
  'must be object',
  'must be string',
  'must NOT have fewer than 2 items',
  'must NOT have more than 3 items',
  'must NOT have fewer than 2 characters',
  'must NOT have more than 60 characters',
  'must be >= 1',
  'must be <= 9',
  'must match pattern "^[a-z]+$"',
  'must match format "uri"',
  'must be equal to one of the allowed values',
  'must be null',
  'must pass "x-kestrel-ascending" keyword validation',
]

describe('humanizeSchemaMessage', () => {
  it('turns type failures into the required message', () => {
    expect(humanizeSchemaMessage(t, 'en', 'must be object')).toBe('This field is required.')
    expect(humanizeSchemaMessage(t, 'en', 'must be string')).toBe('This field is required.')
  })

  it('rewrites length and range keywords', () => {
    expect(humanizeSchemaMessage(t, 'en', 'must NOT have more than 60 characters')).toBe('Must be at most 60 characters.')
    expect(humanizeSchemaMessage(t, 'en', 'must be >= 1')).toBe('Must be at least 1.')
    expect(humanizeSchemaMessage(t, 'en', 'must match pattern "^[a-z]+$"')).toBe('Invalid format.')
  })

  it('words the same message in the admin language', () => {
    expect(humanizeSchemaMessage(tGerman, 'de', 'must NOT have more than 60 characters')).toBe('Darf höchstens 60 Zeichen lang sein.')
  })

  it('writes the numbers of a message in the format of the admin language', () => {
    expect(humanizeSchemaMessage(tGerman, 'de', 'must be >= 1.5')).toBe('Muss mindestens 1,5 sein.')
    expect(humanizeSchemaMessage(tGerman, 'de', 'must NOT have more than 10000 characters')).toBe('Darf höchstens 10.000 Zeichen lang sein.')
    expect(humanizeSchemaMessage(t, 'en', 'must NOT have more than 10000 characters')).toBe('Must be at most 10,000 characters.')
  })

  it('picks the plural form of an item count', () => {
    expect(humanizeSchemaMessage(t, 'en', 'must NOT have fewer than 1 items')).toBe('Add at least 1 item.')
    expect(humanizeSchemaMessage(t, 'en', 'must NOT have fewer than 2 items')).toBe('Add at least 2 items.')
    expect(humanizeSchemaMessage(tGerman, 'de', 'must NOT have more than 1 items')).toBe('Höchstens 1 Eintrag verwenden.')
    expect(humanizeSchemaMessage(tGerman, 'de', 'must NOT have more than 3 items')).toBe('Höchstens 3 Einträge verwenden.')
  })

  it('words a range whose end lies before its start as the date range field does', () => {
    expect(humanizeSchemaMessage(tGerman, 'de', 'must pass "x-kestrel-ascending" keyword validation')).toBe('Das Ende darf nicht vor dem Beginn liegen.')
    expect(humanizeSchemaMessage(t, 'en', "must not be before 'from'")).toBe('The end must not be before the start.')
  })

  it('leaves unknown messages untouched', () => {
    expect(humanizeSchemaMessage(t, 'en', 'unexpected property "foo"')).toBe('unexpected property "foo"')
  })
})

describe('schemaMessageProblem', () => {
  it.each(KNOWN)('maps "%s" to a key both catalogs carry', (message) => {
    const problem = schemaMessageProblem(message)
    expect(problem).not.toBeNull()
    if (problem === null) return
    for (const key of validationKeys(problem)) {
      expect(catalogEntry('en', key)).toBeTypeOf('string')
      expect(catalogEntry('de', key)).toBeTypeOf('string')
    }
  })

  it('knows nothing of an unknown message', () => {
    expect(schemaMessageProblem('unexpected property "foo"')).toBeNull()
  })
})

describe('humanizeSchemaProblem', () => {
  it('moves a missing required property onto the property itself', () => {
    expect(humanizeSchemaProblem(t, 'en', ['0'], "must have required property 'link'")).toEqual({ segments: ['0', 'link'], message: 'This field is required.' })
  })

  it('keeps other problems where they are', () => {
    expect(humanizeSchemaProblem(t, 'en', ['0', 'link'], 'must be object')).toEqual({ segments: ['0', 'link'], message: 'This field is required.' })
  })
})

describe('JSON-schema messages of a booted kestrel', () => {
  it('has a catalog wording for every message the schema checks of blocks, repeater rows and redirect rules send', () => {
    const messages = (['blockSchema', 'navigationRows', 'redirectSchema'] as const).flatMap((name) => (answeredFailure(name).details?.problems ?? []).map((problem) => problem.message))
    expect(messages.length).toBeGreaterThan(0)
    expect(messages.filter((message) => schemaMessageProblem(message) === null)).toEqual([])
  })
})
