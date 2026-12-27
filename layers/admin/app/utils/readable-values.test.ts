import { describe, expect, it } from 'vitest'
import { en } from '../i18n/en'
import { translate } from '../i18n/translate'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { readableValues, type ReadableContext } from './readable-values'

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({
  type,
  required: false,
  unique: false,
  ...extra,
})

const fields: Record<string, SerializedField> = {
  body: field('richtext', { label: 'Text' }),
  featured: field('boolean', { label: 'Hervorgehoben' }),
  parent: field('relation', { label: 'Übergeordnete Seite', relation: { collection: 'pages', many: false } }),
  cta: field('repeater', {
    label: 'Knöpfe',
    options: {
      fields: { caption: field('text', { label: 'Beschriftung' }), big: field('boolean', { label: 'Groß' }) },
    },
  }),
}

const blocks: SerializedBlock[] = [
  { name: 'hero', label: 'Kopfbereich', fields: { headline: field('text', { label: 'Überschrift' }) } },
]

const context: ReadableContext = {
  t: (key) => key,
  lang: 'de',
  fields,
  blocksField: 'content',
  blocks,
  titleOf: (id) => (id === 'a17f3e56-0000-4000-8000-000000000001' ? 'Über uns' : undefined),
}

describe('readableValues', () => {
  it('writes rich text as plain lines, one per paragraph', () => {
    expect(
      readableValues({ body: '<p>Text der <strong>ersten</strong> Fassung.</p><p>Zweiter &lt;b&gt;.</p>' }, context),
    ).toBe('Text:\n  Text der ersten Fassung.\n  Zweiter <b>.')
  })

  it('says yes or no, and names a related record instead of showing its id', () => {
    expect(readableValues({ featured: true, parent: 'a17f3e56-0000-4000-8000-000000000001' }, context)).toBe(
      'Hervorgehoben: field.boolean.yes\n\nÜbergeordnete Seite: Über uns',
    )
  })

  it('never shows an id it cannot name', () => {
    expect(readableValues({ parent: 'b27f3e56-0000-4000-8000-000000000002' }, context)).toBe(
      'Übergeordnete Seite: account.change.reference',
    )
  })

  it('names the fields inside repeated entries and blocks', () => {
    const text = readableValues(
      {
        cta: [{ id: 'x', caption: 'Los', big: false }],
        content: [{ id: 'b1', type: 'hero', props: { headline: 'Hallo' } }],
      },
      context,
    )

    expect(text).toBe(
      'Knöpfe:\n  1.\n    Beschriftung: Los\n    Groß: field.boolean.no\n\neditor.conflictBlocks:\n  Kopfbereich\n    Überschrift: Hallo',
    )
  })

  it('names the default of a block field that is not stored, as the editor shows it', () => {
    const notice: SerializedBlock = {
      name: 'notice',
      label: 'Hinweis',
      fields: {
        dated: field('boolean', { label: 'Datum', default: true }),
        heading: field('text', { label: 'Titel', default: 'Neues' }),
      },
    }
    expect(
      readableValues(
        { content: [{ id: 'b1', type: 'notice', props: { heading: null } }] },
        { ...context, blocks: [notice] },
      ),
    ).toBe('editor.conflictBlocks:\n  Hinweis\n    Datum: field.boolean.yes')
  })

  it('names the aliases of the blocks as the version history does, by block instead of by id', () => {
    const t: ReadableContext['t'] = (key, params) => translate(en, en, key, params)
    const tree = [
      { id: 'b1', type: 'hero', slots: { default: [{ id: 'b2', type: 'hero' }] } },
      { id: 'b3', type: 'hero' },
    ]
    const inEnglish = {
      ...context,
      t,
      lang: 'en',
      locale: 'de',
      fields: { blockAliases: field('json') },
      blockTree: tree,
    }
    expect(
      readableValues({ blockAliases: { de: { b3: 'Team', b1: 'Intro', b2: '' }, en: { x9: 'Lead' } } }, inEnglish),
    ).toBe('Block aliases:\n  Kopfbereich 1: Intro\n  Kopfbereich 3: Team')
    expect(readableValues({ blockAliases: { de: {} } }, inEnglish)).toBe('Block aliases: (empty)')
    expect(
      readableValues(
        { blockAliases: { de: { b1: 'Intro' } } },
        { ...inEnglish, fields: { blockAliases: field('json', { label: 'Editor names' }) } },
      ),
    ).toBe('Editor names:\n  Kopfbereich 1: Intro')
  })

  it('names the parts of the search settings', () => {
    expect(readableValues({ seo: { title: 'Titel', noindex: true } }, context)).toBe(
      'seo.sectionLabel:\n  seo.metaTitle: Titel\n  seo.noindexLabel: field.boolean.yes',
    )
  })

  it('names the metadata as the form does when the collection declares the field', () => {
    expect(
      readableValues(
        { seo: { description: 'Kurz', noindex: true } },
        { ...context, searched: true, fields: { seo: { type: 'json', required: false, unique: false } } },
      ),
    ).toBe('seo.sectionLabel:\n  seo.metaDescription: Kurz\n  seo.noindexLabelSearch: field.boolean.yes')
  })
})
