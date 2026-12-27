import { describe, expect, it } from 'vitest'
import type { SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { copyBody, hasTranslation, skippedUniqueFields, slugFieldsOf } from './duplicate-record'

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})

const fields: Record<string, SerializedField> = {
  slug: field('slug', { unique: true, localized: true }),
  title: field('text', { required: true, localized: true }),
  body: field('json', { localized: true }),
  blockAliases: field('json'),
  status: field('choice', { localized: true }),
  sku: field('text', { unique: true }),
  summary: field('text', { localized: true }),
}
const workflow: Workflow = { field: 'status', live: 'published', draft: 'draft' }

function counter() {
  let n = 0
  return () => `new-${++n}`
}

const source = {
  id: 'p1',
  createdAt: 1,
  updatedAt: 2,
  slug: 'about',
  title: 'About us',
  body: [
    {
      id: 'a',
      type: 'hero',
      props: { heading: 'Hi' },
      slots: { items: [{ id: 'b', type: 'card', props: { text: 'x' } }] },
    },
    { id: 'c', type: 'prose', props: { body: '<p>y</p>' } },
  ],
  blockAliases: { de: { a: 'top', b: 'first-card', gone: 'stale' }, en: { c: 'english-only' } },
  status: 'published',
  sku: 'A-1',
  summary: null,
}

const base = {
  fields,
  source,
  locale: 'de',
  translatable: true,
  workflow,
  blocksEnabled: true,
  titleSuffix: '(copy)',
  genId: counter(),
}

describe('copyBody', () => {
  it('carries an empty required text, which a new entry needs, and leaves out any other field without a value', () => {
    const drafts = {
      ...fields,
      intro: field('richtext', { required: true }),
      level: field('choice', { required: true }),
    }
    const body = copyBody({ ...base, fields: drafts, source: { ...source, title: null, intro: null, level: null } })
    expect(body).toMatchObject({ title: null, intro: null })
    expect(Object.keys(body)).not.toContain('level')
    expect(Object.keys(body)).not.toContain('summary')
  })

  it('takes the language, the title with its suffix and a draft status', () => {
    const body = copyBody({ ...base, genId: counter() })
    expect(body).toMatchObject({ locale: 'de', title: 'About us (copy)', status: 'draft', slug: 'about' })
  })

  it('leaves the language out for a collection without translations', () => {
    expect(copyBody({ ...base, translatable: false, genId: counter() })).not.toHaveProperty('locale')
  })

  it('leaves out unique fields other than the slug, empty values and everything the fields do not serve', () => {
    const body = copyBody({ ...base, genId: counter() })
    expect(body).not.toHaveProperty('sku')
    expect(body).not.toHaveProperty('summary')
    expect(body).not.toHaveProperty('id')
    expect(body).not.toHaveProperty('createdAt')
  })

  it('keeps the status of a collection without a workflow as it was', () => {
    expect(copyBody({ ...base, workflow: undefined, genId: counter() })).toMatchObject({ status: 'published' })
  })

  it('gives every block, nested ones too, a new id and keeps types, props and slots', () => {
    const body = copyBody({ ...base, genId: counter() })
    expect(body.body).toEqual([
      {
        id: 'new-1',
        type: 'hero',
        props: { heading: 'Hi' },
        slots: { items: [{ id: 'new-2', type: 'card', props: { text: 'x' } }] },
      },
      { id: 'new-3', type: 'prose', props: { body: '<p>y</p>' } },
    ])
  })

  it('moves the aliases of the copied language to the new block ids and drops the others', () => {
    const body = copyBody({ ...base, genId: counter() })
    expect(body.blockAliases).toEqual({ de: { 'new-1': 'top', 'new-2': 'first-card' } })
  })

  it('writes no alias field when the copied language had no aliases', () => {
    const body = copyBody({ ...base, locale: 'fr', genId: counter() })
    expect(body).not.toHaveProperty('blockAliases')
  })

  it('does not touch the source', () => {
    const before = JSON.stringify(source)
    copyBody({ ...base, genId: counter() })
    expect(JSON.stringify(source)).toBe(before)
  })

  it('leaves a title without text as it is', () => {
    expect(copyBody({ ...base, source: { ...source, title: '  ' }, genId: counter() }).title).toBe('  ')
  })

  it('drops the resolved path of an internal link', () => {
    const link = { type: 'internal', collection: 'pages', id: 'p2', path: '/x', broken: false }
    const body = copyBody({
      ...base,
      source: { ...source, summary: link },
      fields: { ...fields, summary: field('json') },
      genId: counter(),
    })
    expect(body.summary).toEqual({ type: 'internal', collection: 'pages', id: 'p2' })
  })
})

describe('slugFieldsOf', () => {
  it('lists the slug fields', () => {
    expect(slugFieldsOf(fields)).toEqual(['slug'])
  })
})

describe('hasTranslation', () => {
  it('reads the translation flags of the answer', () => {
    expect(hasTranslation({ _translations: { de: true, en: false } }, 'en', true)).toBe(false)
    expect(hasTranslation({ _translations: { de: true, en: false } }, 'de', true)).toBe(true)
  })

  it('falls back to the title when the answer has no flags', () => {
    expect(hasTranslation({ title: null }, 'de', true)).toBe(false)
    expect(hasTranslation({ title: 'x' }, 'de', true)).toBe(true)
  })

  it('counts a collection without translations as translated', () => {
    expect(hasTranslation({ title: null }, 'de', false)).toBe(true)
  })
})

describe('skippedUniqueFields', () => {
  it('lists the unique fields other than the slug that hold a value', () => {
    expect(skippedUniqueFields(fields, source)).toEqual(['sku'])
  })

  it('lists nothing when those fields are empty', () => {
    expect(skippedUniqueFields(fields, { ...source, sku: null })).toEqual([])
    expect(skippedUniqueFields(fields, { ...source, sku: '' })).toEqual([])
  })
})

describe('a copy of a record with hidden blocks', () => {
  it('keeps every hidden block hidden under its new id', () => {
    const withHidden = {
      ...source,
      body: [
        {
          id: 'a',
          type: 'hero',
          props: {},
          hidden: true,
          slots: { items: [{ id: 'b', type: 'card', props: {}, hidden: true }] },
        },
        { id: 'c', type: 'prose', props: {} },
      ],
    }
    const body = copyBody({ ...base, source: withHidden, genId: counter() })
    expect(body.body).toEqual([
      {
        id: 'new-1',
        type: 'hero',
        props: {},
        hidden: true,
        slots: { items: [{ id: 'new-2', type: 'card', props: {}, hidden: true }] },
      },
      { id: 'new-3', type: 'prose', props: {} },
    ])
  })
})
