import { describe, expect, it } from 'vitest'
import { camelize } from 'vue'
import { createValidator, type Validator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { copyOf, idsIn, oneOf, ownBodySchema } from './__fixtures__/own-body-schemas'
import { random } from './__fixtures__/random'
import { SAFE_LINK_URL_PATTERN } from './app/utils/link-url'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'
import { withBlockMarks } from './block-marks'
import { blockSchema } from './block-schema'
import type { FieldTypes } from './field-types'

type Schema = Record<string, unknown>

const TARGET = 'own.body'
const DIRTY = '<p>Low tide</p><img src=x onerror=x()><script>x()</script>'
const CLEAN = '<p>Low tide</p><img src="x" />'
const PLAIN = 'a <b'
const SAFE = '/tide'

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})
const cells = { text: field('richtext'), target: field('link'), cover: field('media') }
const tones = field('choice', { options: { choices: [{ value: 'calm' }] } })
const BLOCKS: SerializedBlock[] = [
  { name: 'panel', fields: { ...cells, tone: tones, rows: field('repeater', { options: { fields: cells } }) } },
  { name: 'columns', fields: {}, slots: ['main'] },
  { name: 'heading', fields: { text: field('text', { required: true }) } },
  { name: 'tagged', fields: { cell: field('cell') } },
]
const HTML = { type: 'string', format: 'html' }
const variant = (kind: string, text: Schema): Schema => ({
  type: 'object',
  properties: { kind: { const: kind }, text },
  required: ['kind'],
})
const cell = {
  storage: 'json' as const,
  schema: { oneOf: [variant('rich', HTML), variant('plain', { type: 'string' })] },
}
const GENERATED = blockSchema(BLOCKS, { cell })

const validatorOf = (schema: Schema): Promise<Validator> =>
  createValidator({ schemas: { [TARGET]: schema }, maxDepth: 64, maxNodes: 100_000, watch: false }, '/', silentLogger)
const protectedBy = (own: Schema, generated = GENERATED): Promise<Validator> =>
  validatorOf(withBlockMarks(own, generated))

const panel = (props: Schema, type = 'panel'): Schema => ({ type, props })
const everywhere = (props: Schema): unknown[] => [
  panel({ ...props, rows: [props] }),
  { type: 'columns', slots: { main: [panel(props)] } },
]

const entriesOf = (props: Schema, node: Schema = { type: { const: 'panel' } }): Schema => ({
  type: 'array',
  items: { type: 'object', properties: { ...node, props: { type: 'object', properties: props } } },
})
const urlOf = (url: Schema): Schema => ({ target: { type: 'object', properties: { url } } })
const SAID = {
  type: 'object',
  properties: { type: { const: 'panel' }, props: { type: 'object', properties: { text: { type: 'string' } } } },
}
const nested = (inner: Schema): Schema => ({
  type: 'object',
  properties: { slots: { additionalProperties: { type: 'array', items: inner } } },
})
const byVariant = (keyword: 'oneOf' | 'anyOf'): Schema => ({
  type: 'array',
  items: {
    [keyword]: [
      {
        type: 'object',
        properties: { variant: { const: 'a' }, props: { type: 'object', properties: { text: HTML } } },
        required: ['variant'],
      },
      { type: 'object', properties: { variant: { const: 'b' } }, required: ['variant'] },
      { type: 'object', not: { required: ['variant'] } },
    ],
  },
})

const OWN: [string, Schema][] = [
  ['takes any list', { type: 'array' }],
  ['says nothing', {}],
  ['copies the generated schema', copyOf(GENERATED)],
  ['asks a text for a tag at its start', entriesOf({ text: { type: 'string', pattern: '^<p>' } })],
  ['asks a text for nothing but parentheses missing', entriesOf({ text: { type: 'string', pattern: '^[^{}]*$' } })],
  ['restricts the characters of an address', entriesOf(urlOf({ type: 'string', pattern: '^[\\w :/.?=&%#()\\t-]+$' }))],
  ['refuses one spelling of a script', entriesOf(urlOf({ type: 'string', not: { pattern: '^javascript:' } }))],
  ['asks for no j at the start of an address', entriesOf(urlOf({ type: 'string', pattern: '^[^j]' }))],
  ['marks the text without its type', entriesOf({ text: { format: 'html' } })],
  ['marks one branch by a member of its own', byVariant('oneOf')],
  ['marks one of any branches by a member of its own', byVariant('anyOf')],
  [
    'marks the text under a condition',
    {
      type: 'array',
      items: {
        type: 'object',
        if: { properties: { variant: { const: 'a' } } },
        then: true,
        properties: { props: { type: 'object' } },
      },
    },
  ],
  [
    'describes a block under a condition',
    { type: 'array', items: { type: 'object', if: { properties: { type: { const: 'panel' } } }, then: SAID } },
  ],
  [
    'describes a block once, for a slot and under a condition',
    {
      type: 'array',
      items: {
        properties: { slots: { additionalProperties: { items: { $ref: '#/$defs/panel' } } } },
        if: { required: ['props'] },
        then: { $ref: '#/$defs/panel' },
      },
      $defs: { panel: SAID },
    },
  ],
  [
    'describes a block once, for a list and in a rule about it',
    {
      type: 'array',
      items: { anyOf: [{ $ref: '#/$defs/panel' }, { properties: { type: { not: { const: 'panel' } } } }] },
      not: { contains: { $ref: '#/$defs/panel' }, maxItems: 0 },
      $defs: { panel: SAID },
    },
  ],
  ['closes its list', { prefixItems: [{}, {}], unevaluatedItems: false }],
  [
    'asks for one entry of a kind',
    { type: 'array', contains: { type: 'object' }, unevaluatedItems: { type: 'object' } },
  ],
  [
    'refers to itself',
    { type: 'array', items: { type: 'object', properties: { slots: { additionalProperties: { $ref: '#' } } } } },
  ],
  ['stands behind a reference', { $ref: '#/$defs/entries', $defs: { entries: { type: 'array' } } }],
  [
    'refers to a part by its name',
    { type: 'array', items: { $ref: 'node' }, $defs: { node: { $id: 'node', ...nested({ $ref: 'node' }) } } },
  ],
  [
    'refers to a part by the name of the schema',
    {
      $id: 'own.body',
      type: 'array',
      items: { $ref: 'own.body#/$defs/node' },
      $defs: { node: nested({ $ref: 'own.body#/$defs/node' }) },
    },
  ],
  [
    'refers to a part by an address',
    {
      $id: 'https://example.org/own.json',
      type: 'array',
      items: { $ref: 'parts/node.json#/$defs/block' },
      $defs: {
        node: {
          $id: 'parts/node.json',
          $defs: { block: nested({ $ref: '#block' }), other: { $anchor: 'block', $ref: '#/$defs/block' } },
        },
      },
    },
  ],
  [
    'refers to a part by a name with signs',
    {
      type: 'array',
      items: { $ref: 'node#/$defs/a~1b%25' },
      $defs: { node: { $id: 'node', $defs: { 'a/b%': nested({}) } } },
    },
  ],
  [
    'refers to itself by a dynamic anchor',
    {
      $dynamicAnchor: 'list',
      type: 'array',
      items: { type: 'object', properties: { slots: { additionalProperties: { $dynamicRef: '#list' } } } },
    },
  ],
  [
    'refers from a part to that part by a dynamic anchor',
    {
      type: 'array',
      items: { $ref: '#/$defs/node' },
      $defs: { node: { $dynamicAnchor: 'node', ...nested({ $dynamicRef: '#node', type: 'object' }) } },
    },
  ],
]

const UNSAFE = [
  'javascript:x()',
  'JavaScript:x()',
  ' javascript:x()',
  'java\tscript:x()',
  'javascript:x%28%29',
  'data:text/html,x',
  'vbscript:x',
  'x://y',
]

describe.each(OWN)('a body schema that %s', (_name, own) => {
  it('has the rich text of the blocks cleaned and nothing else', async () => {
    const [validator, alone] = [await protectedBy(own), await validatorOf(own)]
    const body = (text: string) => [
      ...everywhere({ text, cover: PLAIN, target: { label: PLAIN, email: PLAIN } }),
      panel({ cell: { kind: 'rich', text } }, 'tagged'),
      panel({ cell: { kind: 'plain', text: PLAIN } }, 'tagged'),
    ]
    expect(validator.sanitize(TARGET, body(DIRTY))).toEqual(body(CLEAN))
    for (const other of [panel({ text: PLAIN, note: PLAIN }, 'heading'), panel({ text: DIRTY }, 'ticker')])
      if (alone.check(TARGET, [other]).ok)
        expect(validator.sanitize(TARGET, [other])).toEqual(alone.sanitize(TARGET, [other]))
  })

  it('refuses an unsafe address at every link, by name, and no other one', async () => {
    const [validator, alone] = [await protectedBy(own), await validatorOf(own)]
    for (const url of [...UNSAFE, SAFE, 'https://example.org', 'MAILTO:a@example.org', '#top', '']) {
      const body = everywhere({ target: { type: 'external', url } })
      const isSafe = !UNSAFE.includes(url) && url !== ''
      const answer = validator.check(TARGET, body)
      expect(answer.ok, url).toBe(isSafe && alone.check(TARGET, body).ok)
      const named = answer.problems
        .filter(({ message }) => message.includes(SAFE_LINK_URL_PATTERN))
        .map(({ path }) => path)
      if (!isSafe)
        expect(named, url).toEqual(
          expect.arrayContaining([
            '/0/props/target/url',
            '/0/props/rows/0/target/url',
            '/1/slots/main/0/props/target/url',
          ]),
        )
    }
  })

  it('has the files of the blocks recorded', () => {
    expect(idsIn(withBlockMarks(own, GENERATED), everywhere({ cover: 'f1', text: PLAIN }))).toEqual(['f1', 'f1', 'f1'])
    const others = [panel({ cover: 'f2', text: PLAIN }, 'ticker')]
    expect(idsIn(withBlockMarks(own, GENERATED), others)).toEqual(idsIn(own, others))
  })

  it('is refused for nothing the schema itself takes', async () => {
    const [validator, alone] = [await protectedBy(own), await validatorOf(own)]
    for (const body of [
      everywhere({ text: DIRTY, target: { type: 'external', url: SAFE }, cover: 'f1' }),
      everywhere({ text: 3, rows: 'none', target: 'low', cover: ['f1'] }),
      [panel({ text: DIRTY, target: { url: UNSAFE[0] } }, 'ticker'), { type: ['panel'] }, 'low', 3, null],
      { first: panel({}) },
      'low',
      null,
    ])
      expect(validator.check(TARGET, body), JSON.stringify(body)).toEqual(alone.check(TARGET, body))
  })
})

it.each<[string, Schema, string]>([
  [
    'is declared twice',
    { type: 'array', $dynamicAnchor: 'node', items: { $dynamicAnchor: 'node', ...nested({ $dynamicRef: '#node' }) } },
    'the reference "$dynamicRef": "#node" at #/items/properties/slots/additionalProperties/items cannot be followed when the server adds the protection of the blocks, because 2 parts of the schema declare "$dynamicAnchor": "node"; ',
  ],
  [
    'is nowhere',
    { type: 'array', items: nested({ $dynamicRef: '#node' }) },
    'because no part of the schema declares "$dynamicAnchor": "node"',
  ],
  [
    'stands in another part',
    { type: 'array', items: { $dynamicRef: '#node' }, $defs: { node: { $dynamicAnchor: 'node' } } },
    'because the part with "$dynamicAnchor": "node" does not hold it',
  ],
  [
    'is another file',
    { type: 'array', items: { $ref: 'https://json-schema.org/draft/2020-12/schema' } },
    'the reference "$ref": "https://json-schema.org/draft/2020-12/schema" at #/items cannot be followed when the server adds the protection of the blocks, because it names no part of the schema; ',
  ],
  [
    'is written in an older way',
    { type: 'array', items: nested({ $recursiveRef: '#' }) },
    'because it belongs to an older version of JSON Schema',
  ],
])('names a reference whose part %s, with the way out', (_name, own, message) => {
  expect(() => withBlockMarks(own, GENERATED)).toThrow(message)
  expect(() => withBlockMarks(own, GENERATED)).toThrow(
    'refer to the part with "$ref" and a JSON Pointer, such as "#/$defs/block"',
  )
})

it('changes nothing where no block holds anything to protect', () => {
  const plain = blockSchema([{ name: 'heading', fields: { text: field('text') } }])
  for (const own of [{ type: 'array' }, { type: 'array', items: { $ref: 'https://example.org/block.json' } }])
    expect(withBlockMarks(own, plain)).toEqual(own)
})

describe('a schema that says plain text where a block has rich text', () => {
  const said = (block: Schema): Schema => ({ type: 'array', items: block })
  const plain = {
    type: 'object',
    properties: {
      text: { type: 'string' },
      rows: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' } } } },
    },
  }
  const panels = { type: 'object', properties: { type: { const: 'panel' }, props: plain }, required: ['type'] }

  it.each<[string, Schema]>([
    ['one block', said(panels)],
    [
      'blocks of several types',
      said({
        oneOf: [
          panels,
          { type: 'object', properties: { type: { enum: ['heading', 'ticker'] }, props: plain }, required: ['type'] },
        ],
      }),
    ],
    [
      'a block whose type may be missing',
      said({ type: 'object', properties: { type: { const: 'panel' }, props: plain } }),
    ],
    ['a block that takes nothing it does not name', said({ allOf: [panels], unevaluatedProperties: false })],
    [
      'a slot',
      said({
        type: 'object',
        properties: { type: { const: 'columns' }, slots: { type: 'object', additionalProperties: said(panels) } },
        required: ['type'],
      }),
    ],
  ])('gets no warning about it for %s, since the text is cleaned in every case', async (_name, own) => {
    expect((await protectedBy(own)).warnings()).toEqual([])
  })

  it('gets one that names the text and the way out where it says so for a block of any type', async () => {
    const own = said({
      type: 'object',
      properties: { type: { type: 'string' }, props: { type: 'object', properties: { text: { type: 'string' } } } },
      required: ['type'],
    })
    const [warning, ...others] = (await protectedBy(own)).warnings()
    expect(others).toEqual([])
    expect(warning?.message).toContain('plain text at #/items/properties/props/properties/text')
    expect(warning?.hint).toContain('by a const or an enum under one property, such as type')
  })

  it('keeps the warning about a text of its own that can be both', async () => {
    const both = said({
      type: 'object',
      properties: {
        type: { const: 'ticker' },
        props: {
          type: 'object',
          properties: { text: { anyOf: [{ type: 'string', format: 'html' }, { type: 'string' }] } },
        },
      },
      required: ['type'],
    })
    const [warning, ...others] = (await protectedBy(both)).warnings()
    expect(others).toEqual([])
    expect(warning?.message).toContain('#/items/properties/props/properties/text')
    expect((await validatorOf(both)).warnings()).toEqual([warning])
  })
})

describe('a prop with more than one spelling', () => {
  const names = [
    'bodyText',
    'mainTarget2x',
    'coverImageURL',
    'h1Text',
    'text_b',
    'body-note',
    'X1',
    'ünterTitel',
    'text',
  ]
  const generated = blockSchema([
    { name: 'panel', fields: Object.fromEntries(names.map((name) => [name, field('richtext')])) },
    { name: 'linked', fields: { mainTarget: field('link'), coverImage: field('media') } },
  ])

  function spellings(name: string): string[] {
    const own = camelize(name)
    const options = [...own].map((sign, index) =>
      /[A-Z]/.test(sign)
        ? [sign, `-${sign}`, `-${sign.toLowerCase()}`]
        : /[0-9_]/.test(sign)
          ? [sign, `-${sign}`]
          : index === 0
            ? [sign, `-${sign}`, sign.toUpperCase()]
            : [sign],
    )
    const all = options.reduce<string[]>(
      (found, signs) => found.flatMap((start) => signs.map((sign) => start + sign)),
      [''],
    )
    return [
      ...all,
      own.toLowerCase(),
      own.toUpperCase(),
      `${own}-`,
      `${own}s`,
      own.replace(/(?=[A-Z])/g, '--'),
      own.replace(/(?=[A-Z])/g, '_'),
    ]
  }

  it('is cleaned in each one a component takes as the prop, and in no other one', async () => {
    const validator = await protectedBy({ type: 'array' }, generated)
    for (const name of names) {
      for (const key of spellings(name)) {
        const isTaken = names.some((other) => camelize(other) === camelize(key))
        expect(validator.sanitize(TARGET, [panel({ [key]: DIRTY })]), key).toEqual([
          panel({ [key]: isTaken ? CLEAN : DIRTY }),
        ])
      }
    }
  })

  it('has an unsafe address refused and its file recorded', async () => {
    const schema = withBlockMarks({ type: 'array' }, generated)
    const validator = await validatorOf(schema)
    for (const key of ['mainTarget', 'main-target', 'main-Target'])
      expect(
        validator.check(TARGET, [panel({ [key]: { type: 'external', url: 'javascript:x()' } }, 'linked')]).ok,
        key,
      ).toBe(false)
    for (const key of ['coverImage', 'cover-image', 'cover-Image'])
      expect(idsIn(schema, [panel({ [key]: 'f1' }, 'linked')]), key).toEqual(['f1'])
    expect(
      validator.check(TARGET, [
        panel({ 'main-target': { type: 'external', url: SAFE }, 'cover-image': 'f1' }, 'linked'),
      ]).ok,
    ).toBe(true)
  })
})

describe('a copy of the generated schema', () => {
  it('still tells a restore which options are not offered any more', async () => {
    const validator = await protectedBy(copyOf(GENERATED))
    expect(
      validator.restoredInspector(TARGET, 'trash')([panel({ tone: 'wild', target: { type: 'external', url: SAFE } })]),
    ).toEqual({ ok: true, problems: [], unknownProperties: [], unoffered: ['/0/props/tone'] })
    expect(validator.warnings()).toEqual([])
  })

  it('asks for the filled places it marks, and a schema without that mark for none', async () => {
    const gap = [panel({ text: '' }, 'heading')]
    expect((await protectedBy(copyOf(GENERATED))).gaps(TARGET, gap, 9)).toEqual(
      (await validatorOf(GENERATED)).gaps(TARGET, gap, 9),
    )
    expect((await protectedBy({ type: 'array' })).gaps(TARGET, gap, 9).total).toBe(0)
  })
})

it('cleans a text inside a list or an object at the place of a rich text, and one of rows held by an object', async () => {
  const validator = await protectedBy({})
  const body = (text: string): unknown => ({
    first: panel({ text: [text, { a: text }], rows: { a: { text } }, note: DIRTY }),
  })
  expect(validator.sanitize(TARGET, body(DIRTY))).toEqual(body(CLEAN))
  expect(validator.check(TARGET, [panel({ target: { url: ['javascript:x()'] } })]).ok).toBe(false)
})

describe('a field type of the project', () => {
  const typed = (schema: Schema): Schema =>
    blockSchema([{ name: 'tagged', fields: { cell: field('cell') } }], {
      cell: { storage: 'json', schema },
    } satisfies FieldTypes)
  const agree = async (schema: Schema, values: readonly unknown[]): Promise<void> => {
    const generated = typed(schema)
    const [stock, open] = [await validatorOf(generated), await protectedBy({ type: 'array' }, generated)]
    for (const value of values) {
      const body = [panel({ cell: value }, 'tagged')]
      expect(open.sanitize(TARGET, body), JSON.stringify(value)).toEqual(stock.sanitize(TARGET, body))
      expect(open.check(TARGET, body).ok, JSON.stringify(value)).toBe(stock.check(TARGET, body).ok)
      expect(open.correctAddresses(TARGET, body), JSON.stringify(value)).toEqual(stock.correctAddresses(TARGET, body))
      expect(idsIn(withBlockMarks({}, generated), body)).toEqual(idsIn(generated, body))
    }
  }
  const URL = { type: 'string', pattern: SAFE_LINK_URL_PATTERN }

  it('keeps the plain text of a variant beside a rich one', async () => {
    await agree({ oneOf: [HTML, { type: 'object', properties: { caption: { type: 'string' } } }] }, [
      DIRTY,
      { caption: PLAIN },
      { caption: DIRTY },
    ])
    await agree(
      {
        oneOf: [
          { type: 'array', items: HTML },
          { type: 'object', properties: { caption: { type: 'string' } } },
        ],
      },
      [[DIRTY], { caption: PLAIN }],
    )
    await agree({ type: 'object', properties: { title: { type: 'string' } }, additionalProperties: HTML }, [
      { title: PLAIN, text: DIRTY },
    ])
    await agree({ type: 'array', prefixItems: [{ type: 'string' }], items: HTML }, [[PLAIN, DIRTY]])
  })

  it('takes the plain address of a variant beside a safe one', async () => {
    const variants = [
      { type: 'object', properties: { kind: { const: 'a' }, url: URL }, required: ['kind', 'url'] },
      { type: 'object', properties: { kind: { const: 'b' }, url: { type: 'string' } }, required: ['kind', 'url'] },
    ]
    await agree({ oneOf: variants }, [
      { kind: 'a', url: SAFE },
      { kind: 'a', url: 'javascript:x()' },
      { kind: 'b', url: 'low' },
    ])
    await agree(
      {
        type: 'object',
        properties: { kind: { type: 'string' }, url: { type: 'string' } },
        if: { properties: { kind: { const: 'a' } } },
        then: { properties: { url: URL } },
      },
      [
        { kind: 'a', url: 'low' },
        { kind: 'b', url: 'low' },
      ],
    )
  })

  it('is followed through its own references, to itself as well', async () => {
    const nested = {
      $id: 'cell',
      type: 'object',
      properties: {
        text: { $ref: '#/$defs/rich' },
        url: { $ref: '#/$defs/url' },
        file: { type: 'string', 'x-kestrel-ref': 'media' },
        inner: { $ref: '#' },
      },
      $defs: { rich: HTML, url: URL },
    }
    await agree(nested, [
      { text: DIRTY, url: SAFE, file: 'f1', inner: { text: DIRTY, file: 'f2', inner: { text: DIRTY } } },
      { inner: { inner: { url: 'low' } } },
    ])
  })

  it('has its marked addresses corrected', async () => {
    const link = {
      type: 'object',
      properties: {
        type: { type: 'string' },
        url: { type: 'string', 'x-kestrel-address': 'url' },
        label: { type: 'string' },
      },
    }
    await agree(link, [
      { type: 'external', url: ' example.org/tide ' },
      { type: 'external', url: ' ' },
      { url: SAFE, label: ' low ' },
    ])
  })
})

const isObject = (value: unknown): value is Schema =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const each = (value: unknown): unknown[] => (Array.isArray(value) ? value : isObject(value) ? Object.values(value) : [])

interface Seen {
  html: string[]
  urls: string[]
  ids: string[]
}

function textsIn(value: unknown): string[] {
  return typeof value === 'string' ? [value] : each(value).flatMap(textsIn)
}

function seenInProps(props: unknown, into: Seen): void {
  if (!isObject(props)) return
  into.html.push(...textsIn(props.text))
  if (isObject(props.target) && typeof props.target.url === 'string') into.urls.push(props.target.url)
  if (typeof props.cover === 'string') into.ids.push(props.cover)
}

function seenIn(body: unknown, into: Seen = { html: [], urls: [], ids: [] }): Seen {
  for (const block of each(body).filter(isObject)) {
    if (block.type === 'panel' && isObject(block.props)) {
      seenInProps(block.props, into)
      each(block.props.rows).forEach((row) => {
        seenInProps(row, into)
      })
    }
    if (isObject(block.slots)) Object.values(block.slots).forEach((slot) => seenIn(slot, into))
  }
  return into
}

describe('any body and any schema of a project', () => {
  const pick = random(7)
  const TEXTS = [DIRTY, PLAIN, '<p>Low</p>', 'javascript:x()', SAFE, 'https://example.org', 'f9', ''] as const
  const text = () => oneOf(pick, TEXTS)
  const anything = (depth: number): unknown => {
    const kind = pick(depth > 0 ? 9 : 5)
    if (kind < 4) return text()
    if (kind === 4) return oneOf<unknown>(pick, [null, 3, true])
    if (kind === 5) return Array.from({ length: pick(3) }, () => anything(depth - 1))
    return Object.fromEntries(
      ['text', 'target', 'cover', 'rows', 'url', 'type', 'note']
        .filter(() => pick(2) === 0)
        .map((name) => [name, anything(depth - 1)]),
    )
  }
  const props = (): Schema => ({
    text: pick(4) === 0 ? anything(2) : text(),
    target: oneOf<unknown>(pick, [{ type: 'external', url: text() }, text(), { url: text() }, null]),
    cover: oneOf<unknown>(pick, ['f1', 'f2', null, 4]),
    ...(pick(4) === 0 ? { note: text() } : {}),
  })
  const block = (depth: number): unknown => {
    if (pick(12) === 0) return anything(2)
    const rows = pick(4) === 0 ? { a: props() } : Array.from({ length: pick(3) }, props)
    const slots =
      depth > 0 && pick(2) === 0
        ? { slots: { [oneOf(pick, ['main', 'side'])]: Array.from({ length: 1 + pick(2) }, () => block(depth - 1)) } }
        : {}
    return {
      type: oneOf(pick, ['panel', 'panel', 'columns', 'heading', 'tagged', 'own']),
      ...(pick(8) === 0 ? {} : { props: { ...props(), rows } }),
      ...slots,
    }
  }

  it('come together with every text cleaned, every unsafe address refused, every file found and nothing else changed', async () => {
    let taken = 0
    let refused = 0
    for (let round = 0; round < 150; round += 1) {
      const own = ownBodySchema(pick, GENERATED)
      const alone = await validatorOf(own).catch(() => undefined)
      if (alone === undefined) continue
      const schema = withBlockMarks(own, GENERATED)
      const validator = await validatorOf(schema)
      for (let turn = 0; turn < 10; turn += 1) {
        const body = Array.from({ length: 1 + pick(2) }, () => block(1))
        const seen = seenIn(body)
        const isUnsafe = seen.urls.some((url) => !new RegExp(SAFE_LINK_URL_PATTERN, 'u').test(url))
        const context = JSON.stringify({ own, body })
        const takes = alone.check(TARGET, body).ok
        if (takes) taken += 1
        if (takes && isUnsafe) refused += 1
        expect(validator.check(TARGET, body).ok, context).toBe(takes && !isUnsafe)
        expect(
          seenIn(validator.sanitize(TARGET, body)).html.filter((found) => /<script|onerror/.test(found)),
          context,
        ).toEqual([])
        expect(idsIn(schema, body), context).toEqual(expect.arrayContaining(seen.ids))
      }
    }
    expect(taken).toBeGreaterThan(50)
    expect(refused).toBeGreaterThan(10)
  }, 120_000)
})

it('is put together in no time for many blocks', () => {
  const many = Array.from({ length: 120 }, (_, index): SerializedBlock => ({
    name: `b${index}`,
    fields: { ...cells, note: field('text') },
    slots: Array.from({ length: 40 }, (_slot, slot) => `s${index}x${slot}`),
  }))
  const generated = blockSchema(many)
  const start = performance.now()
  withBlockMarks({ type: 'array' }, generated)
  expect(performance.now() - start).toBeLessThan(1500)
})
