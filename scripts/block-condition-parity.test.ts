import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createValidator, type Validator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { evaluateCondition } from '../layers/admin/app/utils/kestrel/condition'
import { blockSchema } from '../layers/core/block-schema'
import { ConditionSchemaError, conditionSchema } from '../layers/core/condition-schema'
import { CATEGORY_NAMES, PATTERN_FORMS } from '../layers/core/condition-pattern'
import type { Condition, SerializedBlock } from '../layers/core/app/types/kestrel'

const root = dirname(fileURLToPath(import.meta.url))

const conditions: Condition[] = [
  { field: 'a' },
  { field: 'a', is: 'x' },
  { field: 'a', is: null },
  { field: './a', is: 5 },
  { field: 'a', op: { eq: 'x' } },
  { field: 'a', op: { ne: 'x' } },
  { field: 'a', op: { gt: 5 } },
  { field: 'a', op: { gte: 5 } },
  { field: 'a', op: { lt: 5 } },
  { field: 'a', op: { lte: 5 } },
  { field: 'a', op: { gte: 0, lt: 10 } },
  { field: 'a', op: { in: ['x', 5] } },
  { field: 'a', op: { in: [] } },
  { field: 'a', op: { notIn: ['x'] } },
  { field: 'a', op: { notIn: [] } },
  { field: 'a', op: { regexp: '^x' } },
  { field: 'a', op: { regexp: '^\\p{Lu}' } },
  { field: 'a', op: { regexp: '^.$' } },
  { field: 'a', op: { regexp: '^[\\u{1F600}-\\u{1F64F}]' } },
  { field: 'a', op: { empty: true } },
  { field: 'a', op: { empty: false } },
  { and: [{ field: 'a', is: 'x' }, { field: 'b' }] },
  {
    or: [
      { field: 'a', is: 'y' },
      { field: 'b', is: 'x' },
    ],
  },
  { or: [] },
  { and: [] },
  { not: { field: 'a', op: { in: ['x', 'y'] } } },
]

const values: unknown[] = [undefined, null, '', 'x', 'y', 'xyz', 'Äb', 'äb', '😀', 0, 5, 10, true, [], ['x']]
const samples: Record<string, unknown>[] = values.flatMap((a) =>
  [undefined, 'x'].map((b) => ({ ...(a === undefined ? {} : { a }), ...(b === undefined ? {} : { b }) })),
)

const defaults = values.filter((value) => value !== undefined)

const blockWith = (name: string, condition: Condition, fallback?: unknown): SerializedBlock => ({
  name,
  fields: {
    a: { type: 'json', required: false, unique: false, ...(fallback === undefined ? {} : { default: fallback }) },
    b: { type: 'json', required: false, unique: false },
    target: { type: 'text', required: true, unique: false, condition },
  },
})

const blocks: SerializedBlock[] = conditions.flatMap((condition, i) => [
  blockWith(`c${String(i)}`, condition),
  ...defaults.map((fallback, d) => blockWith(`c${String(i)}d${String(d)}`, condition, fallback)),
])

let validator: Validator

beforeAll(async () => {
  validator = await createValidator(
    { schemas: { 'pages.body': blockSchema(blocks) }, maxDepth: 32, maxNodes: 20_000 },
    root,
    silentLogger,
  )
})

afterAll(() => {
  validator.close()
})

const stands = (type: string, props: Record<string, unknown>): boolean => {
  const body = [{ type, props }]
  return validator.check('pages.body', body).ok && validator.gaps('pages.body', body, 0).total === 0
}

const accepts = (i: number, props: Record<string, unknown>): boolean => stands(`c${String(i)}`, props)

describe('a required block field with a condition', () => {
  it('is required by the server exactly where the admin shows it, Unicode patterns and astral characters included', () => {
    const mismatches: string[] = []
    conditions.forEach((condition, i) => {
      for (const sample of samples) {
        const shown = evaluateCondition(condition, sample)
        if (accepts(i, { ...sample, target: null }) === shown)
          mismatches.push(`${JSON.stringify(condition)} with ${JSON.stringify(sample)}`)
        if (!accepts(i, { ...sample, target: 'filled' }))
          mismatches.push(`${JSON.stringify(condition)} refuses a filled field with ${JSON.stringify(sample)}`)
      }
    })
    expect(mismatches).toEqual([])
  })

  it('is judged by the default of a field that is not stored, as the admin and the component read it', () => {
    const mismatches: string[] = []
    conditions.forEach((condition, i) => {
      defaults.forEach((fallback, d) => {
        for (const sample of samples) {
          const shown = evaluateCondition(condition, { a: fallback, ...sample })
          const accepted = stands(`c${String(i)}d${String(d)}`, sample)
          if (accepted === shown)
            mismatches.push(
              `${JSON.stringify(condition)} with ${JSON.stringify(sample)} and the default ${JSON.stringify(fallback)}`,
            )
        }
      })
    })
    expect(mismatches).toEqual([])
  })

  it('may be left out while hidden and must be present while shown', () => {
    const shownWhenX = conditions.findIndex((condition) => 'field' in condition && condition.is === 'x')
    expect(accepts(shownWhenX, { a: 'y' })).toBe(true)
    expect(accepts(shownWhenX, { a: 'x' })).toBe(false)
  })
})

const rewritten: [string, string[]][] = [
  ['^\\u0041', ['A', 'B', 'u0041']],
  ['^\\uD83D\\uDE00$', ['😀', '😁']],
  ['^[\\uD83D\\uDE00-\\uD83D\\uDE4F]+$', ['😀🙏', '🚀']],
  ['^\\u{41}[\\u{42}-\\u{44}]', ['AC', 'AE']],
  ['^(?<year>\\d{4})-(?<m\u00E4>\\d\\d)$', ['2026-01', '2026-1']],
  ['^a\\sb$', ['a b', 'a\tb', 'a\vb', 'a\u00A0b', 'a\u2028b', 'a\u3000b', 'a\uFEFFb', 'a\u0085b', 'a\u200Bb', 'ab']],
  ['^\\S+$', ['ab', 'a b', 'a\u00A0b', 'a\u200Bb', 'a\uFEFF']],
  ['^[\\s,]+$', [' ,\u00A0', 'a']],
  ['^[^\\s,]+$', ['ab', 'a b', 'a\u00A0b', 'a,b']],
  ['^[\\S]+$', ['ab😀', 'a b', 'a\u2003']],
  ['^[^\\S\\n]+$', [' \t\u00A0', ' \n', 'a']],
  ['^[\\s\\S]*$', ['a\n\u2028😀']],
  ['^.$', ['a', '😀', '\n', '\r', '\u2028', '\u2029', '\u0085']],
  ['^[.]$', ['.', 'a']],
  ['^[^]+$', ['a\n\r😀', '']],
  ['a[]', ['a', 'a]']],
  ['^\\cJ$', ['\n', 'J']],
  ['^[\\b]\\0$', ['\b\0', 'b0']],
  ['\\bfoo\\b', ['a foo!', 'afoo', 'äfoo']],
  ['\\B', ['a😀a', 'ab']],
  ['(?:^-)?\\d{2}', ['a11', '-1']],
  ['^\\p{Letter}+$', ['aä', 'a1']],
  ['^\\P{gc=Decimal_Number}+$', ['ab', 'a1', '\u0663']],
  ['^[\\p{General_Category=Lu}\\p{punct}]+$', ['A!', 'a!']],
  ['^\\p{Script=Greek}+$', ['αβ', 'ab']],
  ['^[^\\p{sc=Cyrillic}]+$', ['ab', 'a\u0431']],
  ['^\\p{Any}\\p{ASCII}$', ['😀a', 'aä']],
  ['^[\\p{ASCII}]+$', ['abc', 'aä']],
  ['[^\\p{ASCII}]', ['ä', 'a']],
  ['^[\\P{ASCII}0]+$', ['ä0', 'a']],
  ['^\\d{04}$', ['2026', '202']],
  ['^a{01}$', ['a', 'a{01}']],
  ['^a{1,02}b{00,}$', ['aa', 'aaa', 'a{1,02}']],
  ['^[[:alpha:]$', [':', '[', 'a', 'b', ']']],
  ['^[a-c-e]+$', ['ab-e', 'd']],
  ['^[-a][b-]$', ['-b', 'a-', 'c-']],
  ['^[--0]$', ['-', '.', '0', '1']],
  ['^\\/\\.\\$\\x41[\\-\\]]$', ['/.$A-', '/.$A]', '/a$A-']],
  ['^a{2,3}?(?:b|c)*(d)?$', ['aabcbd', 'abd']],
]

const refused: [string, string][] = [
  ['a(?=b)', 'look-ahead'],
  ['a(?!b)', 'look-ahead'],
  ['(?<=a)b', 'look-behind'],
  ['(?<!a)b', 'look-behind'],
  ['(a)\\1', 'back-reference'],
  ['(?<x>a)\\k<x>', 'back-reference'],
  ['\\p{Emoji}', '\\p{Emoji}'],
  ['\\p{Script_Extensions=Greek}', '\\p{Script_Extensions=Greek}'],
  ['\\p{Script=Grek}', 'invalid character class range'],
  ['\\uD800', 'surrogate'],
  ['a{1001}', 'invalid repeat count'],
  ['(?:a{100}){11}', 'invalid repeat count'],
]

const row = (pattern: string, required: boolean): SerializedBlock[] =>
  [blockWith('hero', { field: 'a', op: { regexp: pattern } })].map((block) => ({
    ...block,
    fields: {
      ...block.fields,
      target: { type: 'text', required, unique: false, condition: { field: 'a', op: { regexp: pattern } } },
    },
  }))

describe('a pattern that RE2 reads differently from JavaScript', () => {
  it.each(rewritten)('is checked by the server as the admin reads /%s/', async (pattern, texts) => {
    const own = await createValidator(
      { schemas: { 'pages.body': blockSchema(row(pattern, true)) }, maxDepth: 32, maxNodes: 1000 },
      root,
      silentLogger,
    )
    const shown = texts.map((a) => evaluateCondition({ field: 'a', op: { regexp: pattern } }, { a }))
    const required = texts.map(
      (a) => own.gaps('pages.body', [{ type: 'hero', props: { a, target: null } }], 0).total > 0,
    )
    own.close()
    expect(required).toEqual(shown)
  })

  it.each(refused)(
    'refuses the build for /%s/ on a required field, naming block, field and cause',
    (pattern, cause) => {
      const build = (): unknown => blockSchema(row(pattern, true))
      expect(build).toThrow(
        'Block "hero": the required field "target" cannot be checked by the server, because its condition matches "a" against /',
      )
      expect(build).toThrow(cause)
    },
  )

  it.each(refused)('leaves /%s/ to the admin on an optional field', (pattern) => {
    expect(() => blockSchema(row(pattern, false))).not.toThrow()
  })
})

const atoms = [
  'a',
  'b',
  '-',
  ' ',
  ':',
  '\\s',
  '\\S',
  '\\d',
  '\\D',
  '\\w',
  '\\W',
  '\\b',
  '\\B',
  '.',
  '[]',
  '[^]',
  '^',
  '$',
  '|',
  '(?:a|b)',
  '(c)',
  '(?<n\u00E4>d)',
  '\\.',
  '\\/',
  '\\\\',
  '\\[',
  '\\]',
  '\\^',
  '\\$',
  '\\*',
  '\\{',
  '\\}',
  '\\(',
  '\\|',
  '\\f',
  '\\n',
  '\\r',
  '\\t',
  '\\v',
  '\\cj',
  '\\0',
  '\\x2d',
  '\\u002D',
  '\\u{001F600}',
  '\\uD83D\\uDE00',
  '😀',
  'ä',
  '\u00A0',
  '\u2028',
  '\\p{L}',
  '\\P{Lu}',
  '\\p{Script=Latin}',
  '\\p{ASCII}',
  '\\P{ASCII}',
  '\\p{Any}',
  '#',
  '&',
  '\n',
]
const quantifiers = ['', '?', '*', '+?', '{2}', '{02}', '{1,}', '{001,}', '{0,2}', '{1,02}', '{00}']
const members = [
  'a',
  'c',
  'e',
  '-',
  '0',
  '9',
  '[',
  ':',
  '^',
  '&',
  '|',
  '.',
  '(',
  ')',
  '$',
  '*',
  '{',
  '}',
  '0{02}',
  ' ',
  '😀',
  '\u2028',
  '\\s',
  '\\S',
  '\\d',
  '\\D',
  '\\w',
  '\\W',
  '\\b',
  '\\-',
  '\\]',
  '\\[',
  '\\\\',
  '\\^',
  '\\f',
  '\\n',
  '\\r',
  '\\t',
  '\\v',
  '\\cJ',
  '\\0',
  '\\u0041',
  '\\u{1F600}',
  '\\uD83D\\uDE4F',
  '\\p{L}',
  '\\P{N}',
  '\\p{ASCII}',
  '\\P{ASCII}',
  '\\p{Any}',
  '\\P{Any}',
  '\\x41',
]
const unstatable = ['a(?=b)', 'a(?!b)', '(?<=a)b', '(?<!a)b', '(a)\\1', '(?<x>a)\\k<x>', '(?i:a)']
const characters = [
  'a',
  'b',
  'c',
  'd',
  'e',
  'A',
  'Z',
  '-',
  '0',
  '2',
  '9',
  '\u0663',
  ' ',
  ':',
  '.',
  '\n',
  '\r',
  '\t',
  '\v',
  '\f',
  '\u00A0',
  '\u1680',
  '\u2003',
  '\u2028',
  '\u2029',
  '\u3000',
  '\u0085',
  '\u200B',
  '\uFEFF',
  '\b',
  '\0',
  '😀',
  '🙏',
  '\u{10FFFF}',
  'ä',
  'α',
  'Ǆ',
  'ʰ',
  '\u0301',
  'Ⅻ',
  '½',
  '_',
  '‿',
  '«',
  '»',
  '+',
  '€',
  '˘',
  '©',
  '\u00AD',
  '\uE000',
  '\u0378',
  '[',
  ']',
  '^',
  '$',
  '*',
  '{',
  '}',
  '(',
  ')',
  '|',
  '\\',
  '/',
  '#',
  '&',
  '?',
]

const readByJavaScript = (pattern: string): boolean => {
  try {
    new RegExp(pattern, 'u')
    return true
  } catch {
    return false
  }
}

function generator(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state * 48271) % 2147483647
    return state % below
  }
}

const propertyPatterns = [...Object.entries(CATEGORY_NAMES).flat(), 'Any', 'ASCII'].flatMap((name) => [
  `^\\p{${name}}+$`,
  `^[\\P{${name}}]+$`,
  `^[^\\p{${name}}]+$`,
])
const keyedProperties = ['gc', 'General_Category']
  .flatMap((key) => [`^\\p{${key}=Letter}+$`, `^\\P{${key}=Nd}+$`])
  .concat(['sc', 'Script'].flatMap((key) => [`^\\p{${key}=Greek}+$`, `^[\\P{${key}=Latin}]+$`]))

function generatedPatterns(count: number): string[] {
  const below = generator(7)
  const pick = (list: string[]): string => list[below(list.length)] ?? ''
  const several = (most: number, part: () => string): string => Array.from({ length: below(most) }, part).join('')
  const characterClass = (): string =>
    `${below(4) === 0 ? '[^' : '['}${several(6, () => (below(4) === 0 ? '-' : pick(members)))}]`
  const term = (): string =>
    (below(3) === 0 ? characterClass() : pick(atoms)) + (below(2) === 0 ? pick(quantifiers) : '')
  const each = [
    ...atoms,
    ...quantifiers.map((quantifier) => `^a${quantifier}$`),
    ...members.flatMap((member) => [`^[${member}]$`, `^[^${member}]+$`, `[${member}-]`]),
    '^[a-c0-9]+$',
    ...propertyPatterns,
    ...keyedProperties,
  ].filter(readByJavaScript)
  const mixed: string[] = []
  while (mixed.length < count) {
    const pattern = term() + several(5, term)
    if (readByJavaScript(pattern)) mixed.push(pattern)
  }
  return [...each, ...mixed]
}

function formsIn(patterns: string[]): { anywhere: Set<string>; inSet: Set<string> } {
  const names = Object.keys(PATTERN_FORMS)
  const sources = Object.values(PATTERN_FORMS)
  const formOf = (token: string): string =>
    names[sources.findIndex((source) => new RegExp(`^(?:${source})$`, 'su').test(token))] ?? ''
  const tokens = (text: string): string[] => text.match(new RegExp(sources.join('|'), 'gsu')) ?? []
  const sets = patterns.flatMap((pattern) =>
    [...pattern.matchAll(/\\.|\[\^?((?:\\.|[^\]\\])+)\]/gu)].flatMap((found) =>
      found[1] === undefined ? [] : [found[1]],
    ),
  )
  return { anywhere: new Set(patterns.flatMap(tokens).map(formOf)), inSet: new Set(sets.flatMap(tokens).map(formOf)) }
}

const formsOfASet = [
  'braced',
  'pair',
  'unit',
  'byte',
  'control',
  'property',
  'nul',
  'space',
  'nonSpace',
  'boundary',
  'digitOrWord',
  'whitespaceLetter',
  'identity',
  'dash',
  'literal',
]

const condition = (pattern: string): Condition => ({ field: 'a', op: { regexp: pattern } })

const ASTRAL = /[\u{10000}-\u{10FFFF}]/gu

interface KnownDifference {
  form: string
  reason: string
  pattern: string
  text: string
  byTheStandard: boolean
  inThisEngine: boolean
  explains?: (pattern: string, text: string) => boolean
}

const knownDifferences: KnownDifference[] = [
  {
    form: '\\B beside a character outside the basic plane',
    reason:
      'V8 finds a non-boundary inside a surrogate pair, the standard reads code points; the server follows the standard',
    pattern: '\\B',
    text: 'a😀a',
    byTheStandard: false,
    inThisEngine: true,
    explains: (pattern, text) => pattern.includes('\\B') && text.search(ASTRAL) >= 0,
  },
  {
    form: 'a quantified group that holds ^',
    reason:
      'JavaScriptCore departs from the standard; V8, which runs this test, does not, so only the value of the standard is pinned',
    pattern: '(?:^-)?\\d{2}',
    text: 'a11',
    byTheStandard: true,
    inThisEngine: true,
  },
]

describe('a generated pattern', () => {
  const patterns = generatedPatterns(800)
  const refusedPatterns = unstatable.filter(readByJavaScript)

  it('covers every form the rewriter knows, each that a class can hold also inside one', () => {
    const { anywhere, inSet } = formsIn([...patterns, ...refusedPatterns])
    const needed = Object.keys(PATTERN_FORMS).filter((form) => form !== 'flags' || readByJavaScript('(?i:a)'))
    expect(needed.filter((form) => !anywhere.has(form))).toEqual([])
    expect(formsOfASet.filter((form) => !inSet.has(form))).toEqual([])
  })

  it.each(refusedPatterns)('stops at /%s/, which has no RE2 form', (pattern) => {
    expect(() => conditionSchema(condition(pattern))).toThrow(ConditionSchemaError)
  })

  it.each(knownDifferences)(
    'has the listed difference for $form: $reason',
    async ({ pattern, text, byTheStandard, inThisEngine }) => {
      const own = await createValidator(
        {
          schemas: { 'known.pattern': { type: 'object', ...conditionSchema(condition(pattern)) } },
          maxDepth: 32,
          maxNodes: 1000,
        },
        root,
        silentLogger,
      )
      expect(own.check('known.pattern', { a: text }).ok).toBe(byTheStandard)
      own.close()
      expect(evaluateCondition(condition(pattern), { a: text })).toBe(byTheStandard)
      expect(
        new RegExp(pattern, 'u').test(text),
        'the difference is gone or has changed: remove it from the list',
      ).toBe(inThisEngine)
    },
  )

  it("is matched by the server's schema check exactly where the admin and, apart from the listed differences, this engine find it", async () => {
    const below = generator(11)
    const texts = [
      '',
      ...characters,
      'aa',
      'aaa',
      'ab',
      '2026',
      'a{02}',
      'a😀a',
      ...Array.from({ length: 60 }, () =>
        Array.from({ length: 2 + below(4) }, () => characters[below(characters.length)] ?? '').join(''),
      ),
    ]
    const schemas = Object.fromEntries(
      patterns.map((pattern, i) => [
        `generated.p${String(i)}`,
        { type: 'object', ...conditionSchema(condition(pattern)) },
      ]),
    )
    const own = await createValidator({ schemas, maxDepth: 32, maxNodes: 1000 }, root, silentLogger)
    const server = (i: number, a: string): boolean => own.check(`generated.p${String(i)}`, { a }).ok
    const admin: string[] = []
    const engine = patterns.flatMap((pattern, i) => {
      const native = new RegExp(pattern, 'u')
      return texts.flatMap((a) => {
        const found = server(i, a)
        if (found !== evaluateCondition(condition(pattern), { a })) admin.push(`/${pattern}/ on ${JSON.stringify(a)}`)
        if (found === native.test(a)) return []
        const plain = a.replace(ASTRAL, '\u20AC')
        return [
          {
            shown: `/${pattern}/ on ${JSON.stringify(a)}`,
            listed: knownDifferences.find(
              (known) => known.explains?.(pattern, a) === true && server(i, plain) === native.test(plain),
            ),
          },
        ]
      })
    })
    own.close()
    expect(admin.slice(0, 10)).toEqual([])
    expect(
      engine
        .filter(({ listed }) => listed === undefined)
        .map(({ shown }) => shown)
        .slice(0, 10),
    ).toEqual([])
    for (const known of knownDifferences.filter((entry) => entry.explains !== undefined))
      expect(
        engine.some(({ listed }) => listed === known),
        `no generated case shows ${known.form} any more: remove it from the list`,
      ).toBe(true)
  }, 60_000)
})
