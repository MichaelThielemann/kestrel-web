import { describe, it, expect } from 'vitest'
import { en } from '../i18n/en'
import { de } from '../i18n/de'
import { catalogTranslate } from '../i18n/catalog-translate.fixture'
import { humanizeSchemaMessage, humanizeSchemaProblem, schemaMessageProblem } from './schema-messages'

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
]

describe('humanizeSchemaMessage', () => {
  it('turns type failures into the required message', () => {
    expect(humanizeSchemaMessage(t, 'must be object')).toBe('This field is required.')
    expect(humanizeSchemaMessage(t, 'must be string')).toBe('This field is required.')
  })

  it('rewrites length and range keywords', () => {
    expect(humanizeSchemaMessage(t, 'must NOT have fewer than 2 items')).toBe('Add at least 2 item(s).')
    expect(humanizeSchemaMessage(t, 'must NOT have more than 60 characters')).toBe('Must be at most 60 characters.')
    expect(humanizeSchemaMessage(t, 'must be >= 1')).toBe('Must be at least 1.')
    expect(humanizeSchemaMessage(t, 'must match pattern "^[a-z]+$"')).toBe('Invalid format.')
  })

  it('words the same message in the admin language', () => {
    expect(humanizeSchemaMessage(tGerman, 'must NOT have more than 60 characters')).toBe('Darf höchstens 60 Zeichen lang sein.')
  })

  it('leaves unknown messages untouched', () => {
    expect(humanizeSchemaMessage(t, 'unexpected property "foo"')).toBe('unexpected property "foo"')
  })
})

describe('schemaMessageProblem', () => {
  it.each(KNOWN)('maps "%s" to a key both catalogs carry', (message) => {
    const problem = schemaMessageProblem(message)
    expect(problem).not.toBeNull()
    if (problem === null) return
    expect(en[problem.key]).toBeTypeOf('string')
    expect(de[problem.key]).toBeTypeOf('string')
  })

  it('knows nothing of an unknown message', () => {
    expect(schemaMessageProblem('unexpected property "foo"')).toBeNull()
  })
})

describe('humanizeSchemaProblem', () => {
  it('moves a missing required property onto the property itself', () => {
    expect(humanizeSchemaProblem(t, ['0'], "must have required property 'link'")).toEqual({ segments: ['0', 'link'], message: 'This field is required.' })
  })

  it('keeps other problems where they are', () => {
    expect(humanizeSchemaProblem(t, ['0', 'link'], 'must be object')).toEqual({ segments: ['0', 'link'], message: 'This field is required.' })
  })
})
