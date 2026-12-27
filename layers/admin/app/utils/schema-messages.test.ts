import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { SAFE_LINK_URL_PATTERN } from '#kestrel-core/app/utils/link-url'
import { catalogEntry, catalogTranslate } from '../i18n/__fixtures__/catalog-translate'
import { en } from '../i18n/en'
import { humanizeSchemaMessage, humanizeSchemaProblem, schemaMessageProblem } from './schema-messages'
import { validationKeys, validationText } from './validation-text'
import { answeredFailure } from '../actions/__fixtures__/error-answers'

const t = catalogTranslate('en')
const tGerman = catalogTranslate('de')

const KNOWN = [
  "must have required property 'x'",
  'must be object',
  'must be string',
  'must be array,null',
  'must be integer,null',
  'must have at most 2 decimal places',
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
  'matches none of the 2 anyOf schemas',
  'required',
]

describe('humanizeSchemaMessage', () => {
  it('words the bare required answer of the content store in the admin language', () => {
    expect(humanizeSchemaMessage(t, 'en', 'required')).toBe('This field is required.')
    expect(humanizeSchemaMessage(tGerman, 'de', 'required')).not.toBe('required')
  })

  it('says that the account may not change a field the server refused for it', () => {
    expect(humanizeSchemaMessage(t, 'en', 'must not be changed by this account')).toBe(
      `${en['validation.kept']}\nFix: ${en['validation.kept.fix']}`,
    )
  })

  it('says of a refused link address that it is not allowed, and which ones are', () => {
    expect(humanizeSchemaMessage(t, 'en', `must match pattern "${SAFE_LINK_URL_PATTERN}"`)).toBe(
      'This address is not allowed.\nFix: Use an http(s), mailto or tel address, or a path starting with /, # or ?.',
    )
  })

  it('turns type failures into the required message', () => {
    expect(humanizeSchemaMessage(t, 'en', 'must be object')).toBe('This field is required.')
    expect(humanizeSchemaMessage(t, 'en', 'must be string')).toBe('This field is required.')
  })

  it('says of a value of another type that its form is wrong, where the field may be empty', () => {
    expect(humanizeSchemaMessage(t, 'en', 'must be array,null')).toBe('Invalid format.')
    expect(humanizeSchemaMessage(t, 'en', 'must be number,string,null')).toBe('Invalid format.')
  })

  it('says of a value that is no choice what a choice field says, with the way out', () => {
    expect(humanizeSchemaMessage(t, 'en', 'must be equal to one of the allowed values')).toBe(
      validationText(t, 'en', { key: 'validation.invalidSelection' }),
    )
  })

  it('names whole numbers and decimal places as the cause', () => {
    expect(humanizeSchemaMessage(t, 'en', 'must be integer')).toBe('Must be a whole number.')
    expect(humanizeSchemaMessage(t, 'en', 'must be integer,null')).toBe('Must be a whole number.')
    expect(humanizeSchemaMessage(t, 'en', 'must have at most 2 decimal places')).toBe(
      'Must have at most 2 decimal places.',
    )
    expect(humanizeSchemaMessage(tGerman, 'de', 'must have at most 1 decimal place')).toBe(
      'Darf höchstens 1 Nachkommastelle haben.',
    )
    expect(humanizeSchemaMessage(t, 'en', 'must have at most 0 decimal places')).toBe('Must be a whole number.')
  })

  it('rewrites length and range keywords', () => {
    expect(humanizeSchemaMessage(t, 'en', 'must NOT have more than 60 characters')).toBe(
      'Must be at most 60 characters.',
    )
    expect(humanizeSchemaMessage(t, 'en', 'must be >= 1')).toBe('Must be at least 1.')
    expect(humanizeSchemaMessage(t, 'en', 'must match pattern "^[a-z]+$"')).toBe('Invalid format.')
  })

  it('words the same message in the admin language', () => {
    expect(humanizeSchemaMessage(tGerman, 'de', 'must NOT have more than 60 characters')).toBe(
      'Darf höchstens 60 Zeichen lang sein.',
    )
  })

  it('writes the numbers of a message in the format of the admin language', () => {
    expect(humanizeSchemaMessage(tGerman, 'de', 'must be >= 1.5')).toBe('Muss mindestens 1,5 sein.')
    expect(humanizeSchemaMessage(tGerman, 'de', 'must NOT have more than 10000 characters')).toBe(
      'Darf höchstens 10.000 Zeichen lang sein.',
    )
    expect(humanizeSchemaMessage(t, 'en', 'must NOT have more than 10000 characters')).toBe(
      'Must be at most 10,000 characters.',
    )
  })

  it('picks the plural form of an item count', () => {
    expect(humanizeSchemaMessage(t, 'en', 'must NOT have fewer than 1 items')).toBe('At least 1 is needed.')
    expect(humanizeSchemaMessage(t, 'en', 'must NOT have fewer than 2 items')).toBe('At least 2 are needed.')
    expect(humanizeSchemaMessage(tGerman, 'de', 'must NOT have more than 1 items')).toBe('Höchstens 1 ist erlaubt.')
    expect(humanizeSchemaMessage(tGerman, 'de', 'must NOT have more than 3 items')).toBe('Höchstens 3 sind erlaubt.')
  })

  it('words an unknown message as one general sentence, without the server text', () => {
    expect(humanizeSchemaMessage(t, 'en', 'unexpected property "foo"')).toBe(t('validation.refused'))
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
    expect(humanizeSchemaProblem(t, 'en', ['0'], "must have required property 'link'")).toEqual({
      segments: ['0', 'link'],
      message: 'This field is required.',
    })
  })

  it('keeps other problems where they are', () => {
    expect(humanizeSchemaProblem(t, 'en', ['0', 'link'], 'must be object')).toEqual({
      segments: ['0', 'link'],
      message: 'This field is required.',
    })
  })
})

describe('JSON-schema messages of a booted kestrel', () => {
  it('has a catalog wording for every message the schema checks of blocks, repeater rows and redirect rules send', () => {
    const messages = (['blockSchema', 'navigationRows', 'redirectSchema'] as const).flatMap((name) =>
      (answeredFailure(name).details?.problems ?? []).map((problem) => problem.message),
    )
    expect(messages.length).toBeGreaterThan(0)
    expect(messages.filter((message) => schemaMessageProblem(message) === null)).toEqual([])
  })
})

describe("the messages of kestrel's own input check", () => {
  const source = (file: string) =>
    readFileSync(
      fileURLToPath(new URL(`../../../../node_modules/@michaelthielemann/kestrel/dist/${file}`, import.meta.url)),
      'utf8',
    )
      .replace(/\(\{\s+/g, '({ ')
      .replace(/,?\s+\}\)/g, ' })')
      .replace(/,\n\s+(?=message: )/g, ', ')
  const samples = (template: string) =>
    template
      .slice(1, -1)
      .replace(/\$\{jsonType\(value\)\}/g, 'null')
      .replace(/\$\{types[^}]*\}/g, 'string')
      .replace(/\$\{schema\.enum[^}]*\}/g, '"a", "b"')
      .replace(/\$\{JSON\.stringify\(schema\.const\)\}/g, '"a"')
      .replace(/\$\{[^}]*\}/g, '3')
  const messagesOf = (file: string) =>
    [
      ...source(file).matchAll(
        /problems\.push\(\{ path(?::.*?)?, message: (`[^`]*`|"[^"]*") \}\)|\.map\(\(key\) => \(\{ path: [^,]*, message: ("[^"]*") \}\)\)/g,
      ),
    ].map((m) => samples(m[1] ?? m[2] ?? ''))
  const messages = [...new Set([...messagesOf('schema.js'), ...messagesOf('runner.js')])]

  it('are all found in the installed package', () => {
    expect(messages.length).toBeGreaterThanOrEqual(18)
    expect(messages).toContain('is required')
  })

  it('reads every report of a problem the installed package makes', () => {
    const installed = source('schema.js') + source('runner.js')
    const reports = installed.match(/problems\.push\(/g)?.length ?? 0
    const passedOn = installed.match(/problems\.push\(\{ path: [^\n]*?, message: problem\.message \}\)/g)?.length ?? 0
    const read = [...installed.matchAll(/problems\.push\(\{ path(?::.*?)?, message: (?:`[^`]*`|"[^"]*") \}\)/g)].length

    expect(passedOn).toBe(1)
    expect(read).toBe(reports - passedOn)
  })

  it.each(messages)('words %s', (message) => {
    expect(humanizeSchemaMessage(t, 'en', message)).not.toBe(t('validation.refused'))
  })

  it('reads a missing value as required, whatever type was expected', () => {
    for (const message of ['is required', 'expected string, got null', 'expected integer or string, got undefined']) {
      expect(humanizeSchemaMessage(t, 'en', message)).toBe('This field is required.')
    }
    expect(humanizeSchemaMessage(t, 'en', 'expected string, got number')).toBe('Invalid format.')
    expect(humanizeSchemaMessage(t, 'en', 'longer than maxLength 80')).toBe('Must be at most 80 characters.')
  })
})

describe('a minimum length of one', () => {
  it.each(['must NOT have fewer than 1 characters', 'shorter than minLength 1'])(
    'reads as any other empty required field: %s',
    (message) => {
      expect(humanizeSchemaMessage(t, 'de', message)).toBe(humanizeSchemaMessage(t, 'de', 'is required'))
    },
  )

  it('keeps naming a longer minimum', () => {
    expect(humanizeSchemaMessage(t, 'de', 'shorter than minLength 2')).not.toBe(
      humanizeSchemaMessage(t, 'de', 'is required'),
    )
  })
})
