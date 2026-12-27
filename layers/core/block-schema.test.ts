import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { extractionHash } from '@michaelthielemann/kestrel-references-default/impl'
import { createValidator, type Validator } from '@michaelthielemann/kestrel-validate-jsonschema/impl'
import { silentLogger } from '@michaelthielemann/kestrel/logger'
import { boundaryCast } from './app/utils/cast'
import { blockSchema } from './block-schema'
import { linkValueSchema } from './block-shape'
import { SAFE_LINK_URL_PATTERN } from './app/utils/link-url'
import type { SerializedBlock } from './app/types/kestrel'

const root = dirname(fileURLToPath(import.meta.url))

const blocks: SerializedBlock[] = [
  {
    name: 'gallery',
    fields: {
      images: { type: 'media', required: false, unique: false, options: { multiple: true } },
      cover: { type: 'media', required: false, unique: false },
      pages: { type: 'relation', required: false, unique: false, relation: { collection: 'pages', many: true } },
      author: { type: 'relation', required: false, unique: false, relation: { collection: 'authors', many: false } },
    },
  },
]

let validator: Validator

beforeAll(async () => {
  validator = await createValidator(
    { schemas: { 'pages.body': blockSchema([...blocks, linkBlock, columnsBlock]) }, maxDepth: 32, maxNodes: 20_000 },
    root,
    silentLogger,
  )
})

afterAll(() => {
  validator.close()
})

const linkBlock: SerializedBlock = { name: 'teaser', fields: { cta: { type: 'link', required: false, unique: false } } }
const columnsBlock: SerializedBlock = { name: 'columns', fields: {}, slots: ['left', 'right'] }

function checkLink(cta: unknown): boolean {
  return validator.check('pages.body', [{ type: 'teaser', props: { cta } }]).ok
}

function check(props: Record<string, unknown>): boolean {
  return validator.check('pages.body', [{ type: 'gallery', props }]).ok
}

describe('blockSchema for media and relation fields', () => {
  it('accepts arrays of ids for a multiple media field and a multiple relation field', () => {
    expect(check({ images: ['media-1', 'media-2'], pages: ['page-1', 'page-2'] })).toBe(true)
  })

  it('accepts an empty array for a multiple field', () => {
    expect(check({ images: [], pages: [] })).toBe(true)
  })

  it('accepts a plain id string for a single media field and a single relation field', () => {
    expect(check({ cover: 'media-1', author: 'author-1' })).toBe(true)
  })

  it('rejects a string in the multiple media field', () => {
    expect(check({ images: 'media-1' })).toBe(false)
  })

  it('rejects a string in the multiple relation field', () => {
    expect(check({ pages: 'page-1' })).toBe(false)
  })

  it('rejects an array in the single media field', () => {
    expect(check({ cover: ['media-1'] })).toBe(false)
  })

  it('rejects an array in the single relation field', () => {
    expect(check({ author: ['author-1'] })).toBe(false)
  })
})

describe('blockSchema marks where ids of other documents live', () => {
  type Schema = Record<string, unknown>
  const at = (schema: Schema, ...keys: string[]): Schema =>
    keys.reduce<Schema>((node, key) => boundaryCast<Schema>(node[key], 'json'), schema)
  const props = (schema: Schema, block: string): Schema =>
    at(schema, '$defs', block, 'properties', 'props', 'properties')
  const branch = (field: Schema): Schema => boundaryCast<Schema[]>(field.anyOf, 'json')[0] ?? {}

  it('marks a single media field and every item of a multiple one as media ids', () => {
    const gallery = props(blockSchema(blocks), 'gallery')
    expect(branch(at(gallery, 'cover'))).toEqual({ type: 'string', 'x-kestrel-ref': 'media' })
    expect(branch(at(gallery, 'images'))).toEqual({
      type: 'array',
      items: { type: 'string', 'x-kestrel-ref': 'media' },
    })
  })

  it('marks a relation field with the collection it points to, single and multiple', () => {
    const gallery = props(blockSchema(blocks), 'gallery')
    expect(branch(at(gallery, 'author'))).toEqual({ type: 'string', 'x-kestrel-ref': 'authors' })
    expect(branch(at(gallery, 'pages'))).toEqual({ type: 'array', items: { type: 'string', 'x-kestrel-ref': 'pages' } })
  })

  it('marks media fields inside a repeater', () => {
    const slides: SerializedBlock = {
      name: 'slides',
      fields: {
        items: {
          type: 'repeater',
          required: true,
          unique: false,
          options: { fields: { picture: { type: 'media', required: true, unique: false } } },
        },
      },
    }
    const items = at(props(blockSchema([slides]), 'slides'), 'items')
    expect(branch(at(branch(items), 'items', 'properties', 'picture'))).toEqual({
      type: 'string',
      'x-kestrel-ref': 'media',
    })
  })

  it('still validates marked fields like plain strings', () => {
    expect(check({ cover: 'media-1', images: ['media-2'], author: 'author-1', pages: ['page-1'] })).toBe(true)
  })
})

describe('blockSchema and the references index', () => {
  const model = { types: { pages: { kind: 'multi' as const, fields: { body: { type: 'json' as const } } } } }
  const hashOf = (schema: Record<string, unknown>): string =>
    extractionHash(
      { targets: { media: { media: true }, pages: { content: 'pages' } }, schemas: { 'pages.body': { schema } } },
      model,
    )
  const unmarked = (schema: Record<string, unknown>): Record<string, unknown> =>
    boundaryCast<Record<string, unknown>>(
      JSON.parse(JSON.stringify(schema).replaceAll(/,"x-kestrel-ref":"[a-z]+"/g, '')),
      'json',
    )

  it('changes the extraction hash when only the markers change, so the next boot rebuilds the index', () => {
    const schema = blockSchema(blocks)
    expect(hashOf(schema)).not.toBe(hashOf(unmarked(schema)))
  })

  it('keeps the extraction hash for a change the walk does not read', () => {
    const schema = blockSchema(blocks)
    expect(hashOf({ ...schema, $comment: 'regenerated' })).toBe(hashOf(schema))
  })
})

describe('blockSchema and a prop with a default, which the component fills in where nothing is stored', () => {
  const text = { type: 'text', required: true, unique: false } as const
  const defaulted: SerializedBlock = {
    name: 'defaulted',
    fields: {
      heading: { ...text, default: 'News' },
      dated: { type: 'boolean', required: true, unique: false, default: true },
      note: { ...text, default: 'Today', condition: { field: 'dated', is: false } },
      rows: {
        type: 'repeater',
        required: false,
        unique: false,
        options: { fields: { label: { ...text, default: 'More' } } },
      },
    },
  }
  const hollow = ['', null, []].map((value, i): SerializedBlock => ({
    name: `hollow${String(i)}`,
    fields: { heading: { ...text, type: 'json', default: value } },
  }))
  const ends = { none: { from: null, to: null }, one: { from: 0, to: null }, both: { from: 0, to: 1 } }
  const ranges = Object.entries(ends).map(([name, value]): SerializedBlock => ({
    name: `range-${name}`,
    fields: { period: { type: 'dateRange', required: true, unique: false, default: value } },
  }))
  let defaults: Validator
  const accepts = (props: Record<string, unknown>, type = 'defaulted'): boolean => {
    const body = [{ type, props }]
    return defaults.check('pages.body', body).ok && defaults.gaps('pages.body', body, 0).total === 0
  }

  beforeAll(async () => {
    defaults = await createValidator(
      { schemas: { 'pages.body': blockSchema([defaulted, ...hollow, ...ranges]) }, maxDepth: 32, maxNodes: 20_000 },
      root,
      silentLogger,
    )
  })

  afterAll(() => {
    defaults.close()
  })

  it('accepts a required prop that is not stored, also one its condition shows', () => {
    expect(accepts({})).toBe(true)
    expect(accepts({ dated: false })).toBe(true)
  })

  it('refuses null for a required prop, which the default does not replace', () => {
    expect(accepts({ heading: null })).toBe(false)
    expect(accepts({ dated: null })).toBe(false)
    expect(accepts({ dated: false, note: null })).toBe(false)
  })

  it('keeps a prop required whose default is itself empty', () => {
    expect(hollow.map((block) => accepts({}, block.name))).toEqual([false, false, false])
  })

  it('keeps a range required whose default lacks an end, as it refuses the same range stored', () => {
    const named = Object.entries(ends).map(([name, value]) => [
      accepts({}, `range-${name}`),
      accepts({ period: value }, `range-${name}`),
    ])
    expect(named).toEqual([
      [false, false],
      [false, false],
      [true, true],
    ])
  })

  it('keeps a field of a repeater row required, since a stored row gets no default', () => {
    expect(accepts({ rows: [{ label: 'One' }] })).toBe(true)
    expect(accepts({ rows: [{}] })).toBe(false)
  })
})

describe('blockSchema rejects an alias on the node itself', () => {
  it("rejects a block node carrying an alias key: it lives in the collection's blockAliases field instead", () => {
    expect(validator.check('pages.body', [{ type: 'gallery', alias: 'hero-teaser', props: {} }]).ok).toBe(false)
  })
})

describe('blockSchema and slots', () => {
  it('accepts the slots a block declares, empty or filled, and rejects a slot it does not declare, even an empty one', () => {
    expect(
      validator.check('pages.body', [{ type: 'columns', slots: { left: [{ type: 'teaser' }], right: [] } }]).ok,
    ).toBe(true)
    expect(validator.check('pages.body', [{ type: 'columns', slots: { left: [], main: [] } }]).ok).toBe(false)
  })
})

describe('blockSchema and hidden blocks', () => {
  it('accepts hidden: true on a node and refuses every other value under that key', () => {
    expect(validator.check('pages.body', [{ type: 'gallery', hidden: true, props: {} }]).ok).toBe(true)
    expect(
      validator.check('pages.body', [
        { type: 'teaser', props: {} },
        { type: 'gallery', hidden: true },
      ]).ok,
    ).toBe(true)
    for (const value of [false, 'true', 1, null])
      expect(validator.check('pages.body', [{ type: 'gallery', hidden: value }]).ok, String(value)).toBe(false)
  })
})

describe('blockSchema for link fields', () => {
  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    '\tjavascript:alert(1)',
    'data:text/html,<p>x</p>',
    'vbscript:msgbox(1)',
    'kontakt',
  ])('rejects the external target %j', (url) => {
    expect(checkLink({ type: 'external', url })).toBe(false)
  })

  it.each([
    'https://example.com',
    'HTTPS://example.com/a?b=1',
    'http://example.com',
    'mailto:team@example.com',
    'tel:+4930123',
    '/kontakt',
    '#top',
    '?page=2',
  ])('accepts the external target %j', (url) => {
    expect(checkLink({ type: 'external', url })).toBe(true)
  })

  it('accepts internal, email and tel links in their stored shape', () => {
    expect(checkLink({ type: 'internal', collection: 'pages', id: '1', hash: 'team', label: 'Team' })).toBe(true)
    expect(checkLink({ type: 'email', email: 'team@example.com' })).toBe(true)
    expect(checkLink({ type: 'tel', tel: '+49 30 123' })).toBe(true)
    expect(checkLink(null)).toBe(true)
  })

  it('takes null for the text of a link of every type, and nowhere else in it', () => {
    for (const link of [
      { type: 'internal', collection: 'pages', id: '1' },
      { type: 'external', url: '/contact' },
      { type: 'email', email: 'a@b.test' },
      { type: 'tel', tel: '030' },
    ]) {
      expect(checkLink({ ...link, label: null }), link.type).toBe(true)
    }
    expect(checkLink({ type: 'external', url: null })).toBe(false)
    expect(checkLink({ type: 'internal', collection: 'pages', id: '1', hash: null })).toBe(false)
  })

  it('rejects a member the link field never stores', () => {
    expect(checkLink({ type: 'internal', collection: 'pages', id: '1', path: '/elsewhere' })).toBe(false)
    expect(checkLink({ type: 'external', url: 'https://example.com', href: 'javascript:alert(1)' })).toBe(false)
  })

  it('uses the same target rule as the navigation schema', () => {
    const navigation = boundaryCast<{
      $defs: { link: { oneOf: Array<{ properties: Record<string, { pattern?: string }> }> } }
    }>(JSON.parse(readFileSync(join(root, 'schemas', 'settings.navigation.json'), 'utf8')), 'json')
    const external = navigation.$defs.link.oneOf.find((branch) => branch.properties.url !== undefined)
    expect(external?.properties.url?.pattern).toBe(SAFE_LINK_URL_PATTERN)
  })
})

describe('blockSchema states the bounds a field declares', () => {
  const bounded: SerializedBlock[] = [
    {
      name: 'spec',
      fields: {
        title: { type: 'text', required: false, unique: false, options: { minLength: 2, maxLength: 5 } },
        score: { type: 'number', required: false, unique: false, options: { min: 1, max: 10 } },
        rows: {
          type: 'repeater',
          required: false,
          unique: false,
          options: {
            min: 1,
            max: 2,
            fields: { label: { type: 'text', required: false, unique: false, options: { maxLength: 3 } } },
          },
        },
        files: { type: 'media', required: false, unique: false, options: { multiple: true, max: 2 } },
        tags: {
          type: 'choice',
          required: false,
          unique: false,
          options: { multiple: true, max: 2, choices: [{ value: 'a' }, { value: 'b' }, { value: 'c' }] },
        },
        poster: { type: 'media', required: false, unique: false, options: { accept: 'image' } },
        clip: { type: 'media', required: false, unique: false, options: { accept: ['video/*', 'Audio/MPEG'] } },
        anyFile: { type: 'media', required: false, unique: false, options: { accept: 'any' } },
        price: { type: 'number', required: false, unique: false, options: { decimals: 2 } },
        ratio: { type: 'number', required: false, unique: false, options: { integer: false } },
        shots: { type: 'media', required: false, unique: false, options: { multiple: true, min: 2 } },
        votes: {
          type: 'choice',
          required: false,
          unique: false,
          options: { multiple: true, min: 2, choices: [{ value: 'a' }, { value: 'b' }] },
        },
        pages: {
          type: 'relation',
          required: false,
          unique: false,
          options: { min: 2, max: 3 },
          relation: { collection: 'pages', many: true },
        },
        steps: { type: 'repeater', required: false, unique: false, options: { min: 2, fields: {} } },
      },
    },
  ]
  let bounds: Validator

  beforeAll(async () => {
    bounds = await createValidator(
      { schemas: { 'pages.body': blockSchema(bounded) }, maxDepth: 32, maxNodes: 20_000 },
      root,
      silentLogger,
    )
  })

  afterAll(() => {
    bounds.close()
  })

  function problems(props: Record<string, unknown>): string[] {
    const result = bounds.check('pages.body', [{ type: 'spec', props }])
    return result.ok
      ? []
      : result.problems
          .filter((problem) => problem.message !== 'must be null')
          .map((problem) => `${problem.path} ${problem.message}`)
  }

  it('refuses a text outside minLength and maxLength and takes an empty one', () => {
    expect(problems({ title: '123456' })).toEqual(['/0/props/title must NOT have more than 5 characters'])
    expect(problems({ title: '1' })).toEqual(['/0/props/title must NOT have fewer than 2 characters'])
    expect(problems({ title: '' })).toEqual([])
    expect(problems({ title: '12345' })).toEqual([])
  })

  it('refuses a number outside min and max on either side', () => {
    expect(problems({ score: 11 })).toEqual(['/0/props/score must be <= 10'])
    expect(problems({ score: 0 })).toEqual(['/0/props/score must be >= 1'])
    expect(problems({ score: 1 })).toEqual([])
    expect(problems({ score: 10 })).toEqual([])
  })

  it('refuses more entries than max of a repeater, a multiple media field, a multiple choice and a relation with many', () => {
    expect(problems({ rows: [{}, {}, {}] })).toEqual(['/0/props/rows must NOT have more than 2 items'])
    expect(problems({ files: ['a', 'b', 'c'] })).toEqual(['/0/props/files must NOT have more than 2 items'])
    expect(problems({ tags: ['a', 'b', 'c'] })).toEqual(['/0/props/tags must NOT have more than 2 items'])
    expect(problems({ pages: ['a', 'b', 'c', 'd'] })).toEqual(['/0/props/pages must NOT have more than 3 items'])
    expect(problems({ rows: [{}], files: ['a', 'b'], tags: ['a', 'b'], pages: ['a', 'b', 'c'] })).toEqual([])
    expect(problems({ rows: [] })).toEqual([])
  })

  it('refuses fewer entries than min of each list and takes an empty one', () => {
    for (const list of ['shots', 'votes', 'pages', 'steps']) {
      const entries = list === 'steps' ? [{}, {}] : ['a', 'b']
      expect(problems({ [list]: entries.slice(0, 1) }), list).toEqual([
        `/0/props/${list} must NOT have fewer than 2 items`,
      ])
      expect([problems({ [list]: [] }), problems({ [list]: null }), problems({ [list]: entries })], list).toEqual([
        [],
        [],
        [],
      ])
    }
  })

  it('refuses a fraction in a number without decimal places and more places than decimals', () => {
    expect(problems({ score: 1.5 })).toEqual(['/0/props/score must be integer'])
    expect(problems({ price: 1.255 })).toEqual(['/0/props/price must have at most 2 decimal places'])
    expect(problems({ price: 1.25, ratio: 0.3333 })).toEqual([])
  })

  it('checks the bounds of a field inside a repeater row', () => {
    expect(problems({ rows: [{ label: 'long' }] })).toEqual([
      '/0/props/rows/0/label must NOT have more than 3 characters',
    ])
  })

  it('marks a media field with the types it accepts, image as image/*, and leaves any and an unset accept unmarked', () => {
    const node = boundaryCast<{
      $defs: { spec: { properties: { props: { properties: Record<string, Record<string, unknown>> } } } }
    }>(blockSchema(bounded), 'json').$defs.spec.properties.props.properties
    const idOf = (field: string): Record<string, unknown> =>
      boundaryCast<{ anyOf: Record<string, unknown>[] }>(node[field], 'json').anyOf[0] ?? {}
    expect(idOf('poster')['x-kestrel-accept']).toEqual(['image/*'])
    expect(idOf('clip')['x-kestrel-accept']).toEqual(['video/*', 'audio/mpeg'])
    expect(idOf('anyFile')).not.toHaveProperty('x-kestrel-accept')
    const items = boundaryCast<{ items: Record<string, unknown> }>(idOf('files'), 'json').items
    expect(items).not.toHaveProperty('x-kestrel-accept')
  })

  it('marks every item of a multiple media field with its accept list', () => {
    const multiple: SerializedBlock[] = [
      {
        name: 'reel',
        fields: {
          clips: { type: 'media', required: true, unique: false, options: { multiple: true, accept: ['video/*'] } },
        },
      },
    ]
    const schema = boundaryCast<{ $defs: { reel: { properties: { props: { properties: { clips: unknown } } } } } }>(
      blockSchema(multiple),
      'json',
    )
    expect(
      boundaryCast<{ anyOf: { items: unknown }[] }>(schema.$defs.reel.properties.props.properties.clips, 'json')
        .anyOf[0]?.items,
    ).toMatchObject({ 'x-kestrel-ref': 'media', 'x-kestrel-accept': ['video/*'] })
  })
})

describe('the parts of a link address in the shipped schemas', () => {
  const marks = (properties: Record<string, object>): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(properties).flatMap(([name, schema]) =>
        'x-kestrel-address' in schema ? [[name, schema['x-kestrel-address']]] : [],
      ),
    )

  it('are marked in a link value, so the server corrects them', () => {
    expect(marks(boundaryCast<{ properties: Record<string, object> }>(linkValueSchema(), 'json').properties)).toEqual({
      url: 'url',
      email: 'email',
      tel: 'tel',
      hash: 'hash',
    })
  })

  it('are marked in both kinds of navigation link', () => {
    const schema = boundaryCast<{ $defs: { link: { oneOf: { properties: Record<string, object> }[] } } }>(
      JSON.parse(readFileSync(join(root, 'schemas/settings.navigation.json'), 'utf8')),
      'json',
    )
    expect(schema.$defs.link.oneOf.map((branch) => marks(branch.properties))).toEqual([
      { hash: 'hash' },
      { url: 'url' },
    ])
  })
})
