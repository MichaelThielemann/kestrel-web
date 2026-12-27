import { describe, expect, it } from 'vitest'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { fieldContentEqual } from './field-content'

const field = (type: string, rest: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...rest,
})

const rowFields = {
  label: field('text', { default: 'Row' }),
  link: field('link'),
  data: field('json'),
  rows: field('repeater', { options: { fields: { note: field('text') } } }),
}
const fields = {
  title: field('text'),
  bio: field('richtext'),
  seo: field('json'),
  data: field('json'),
  swatch: field('swatch'),
  tone: field('choice'),
  link: field('link'),
  rows: field('repeater', { options: { fields: rowFields } }),
  body: field('json'),
}
const blockFields = {
  hero: {
    heading: field('text'),
    kicker: field('text', { default: 'New' }),
    data: field('json'),
    rows: field('repeater', { options: { fields: rowFields } }),
    period: field('dateRange'),
  },
  section: {},
}
const equal = fieldContentEqual(() => ({ fields, blocksField: 'body', blockFields }))
const hero = (props?: Record<string, unknown>, rest: Record<string, unknown> = {}) => [
  { id: 'b1', type: 'hero', ...(props === undefined ? {} : { props }), ...rest },
]

describe('the content of a field', () => {
  it('is the same whether a text in it is empty, null or missing', () => {
    expect(equal('title', '', null)).toBe(true)
    expect(equal('bio', null, '')).toBe(true)
    expect(equal('seo', { title: '' }, {})).toBe(true)
    expect(equal('seo', { title: null, noindex: true }, { noindex: true, description: '' })).toBe(true)
    expect(equal('seo', { description: '' }, null)).toBe(true)
    expect(equal('link', { type: 'external', url: '/a', label: null }, { type: 'external', url: '/a' })).toBe(true)
    expect(equal('rows', [{ label: '' }], [{ label: null }])).toBe(true)
    expect(equal('rows', [{ label: '', rows: [{ note: '' }] }], [{ rows: [{}] }])).toBe(true)
    expect(equal('rows', [], null)).toBe(true)
  })

  it('differs with every other change', () => {
    expect(equal('title', ' ', null)).toBe(false)
    expect(equal('title', 'a', '')).toBe(false)
    expect(equal('seo', { noindex: false }, {})).toBe(false)
    expect(equal('link', { type: 'external', url: '/a' }, null)).toBe(false)
    expect(equal('rows', [{ label: '' }], [])).toBe(false)
    expect(equal('rows', [{ label: 'a' }, { label: 'b' }], [{ label: 'b' }, { label: 'a' }])).toBe(false)
    expect(equal('rows', [{ label: 'a', rows: [{ note: 'x' }] }], [{ label: 'a', rows: [{ note: 'y' }] }])).toBe(false)
  })

  it('counts exactly in a JSON value and in a type of the project, except that no value is none', () => {
    expect(equal('data', { a: '' }, { a: null })).toBe(false)
    expect(equal('data', { a: '' }, {})).toBe(false)
    expect(equal('swatch', { hex: '' }, { hex: null })).toBe(false)
    expect(equal('rows', [{ data: { a: '' } }], [{ data: {} }])).toBe(false)
    expect(equal('unknown', { a: '' }, { a: null })).toBe(false)
    expect(equal('data', undefined, null)).toBe(true)
  })

  it('knows a default only for a prop that is not stored: emptied and not stored are two states there', () => {
    expect(equal('body', hero({ heading: '' }), hero())).toBe(true)
    expect(equal('body', hero({ heading: '', period: { from: null, to: null } }), hero({ heading: null }))).toBe(true)
    expect(equal('body', hero({ kicker: '' }), hero({}))).toBe(false)
    expect(equal('body', hero({ kicker: '' }), hero({ kicker: null }))).toBe(true)
    expect(equal('body', hero({ rows: [{ label: '' }] }), hero({ rows: [{}] }))).toBe(true)
    expect(equal('body', hero({ data: { a: '' } }), hero({ data: { a: null } }))).toBe(false)
  })

  it('sees every change of the block tree, at any depth', () => {
    const inside = (heading: string | null, slot = 'main') => [
      { id: 's', type: 'section', slots: { [slot]: hero({ heading }) } },
    ]
    expect(equal('body', inside(''), inside(null))).toBe(true)
    expect(equal('body', inside('a'), inside('b'))).toBe(false)
    expect(equal('body', inside('a'), inside('a', 'aside'))).toBe(false)
    expect(equal('body', hero({}, { slots: { main: [] } }), hero({}))).toBe(true)
    expect(equal('body', hero({}, { hidden: true }), hero({}))).toBe(false)
    expect(equal('body', hero({ heading: 'a' }), [])).toBe(false)
    expect(equal('body', [...hero(), ...inside('a')], [...inside('a'), ...hero()])).toBe(false)
    expect(equal('body', null, [])).toBe(true)
  })
})

describe('the memory of the comparison', () => {
  const counting = (text: string) => {
    const reads = { count: 0 }
    return {
      reads,
      block: {
        id: 'b1',
        type: 'hero',
        props: {
          get heading() {
            reads.count++
            return text
          },
        },
      },
    }
  }

  it('compares two blocks it found equal once, and answers from memory after that', () => {
    const { reads, block } = counting('Hello')
    const saved = { id: 'b1', type: 'hero', props: { heading: 'Hello' } }
    expect(equal('body', [block], [saved])).toBe(true)
    const first = reads.count
    expect(equal('body', [block], [saved])).toBe(true)
    expect(reads.count).toBe(first)
  })

  it('does not remember two blocks that differed', () => {
    const { reads, block } = counting('Bye')
    const saved = { id: 'b1', type: 'hero', props: { heading: 'Hello' } }
    expect(equal('body', [block], [saved])).toBe(false)
    const first = reads.count
    expect(equal('body', [block], [saved])).toBe(false)
    expect(reads.count).toBeGreaterThan(first)
  })
})
