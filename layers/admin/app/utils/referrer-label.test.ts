import { describe, it, expect } from 'vitest'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import {
  fieldPathLabel,
  isMountReferrer,
  isTechnicalId,
  referrerHref,
  referrerLabel,
  referrerLocale,
  referrerLocalesLabel,
  referrerPath,
  referrerKey,
} from './referrer-label'

const pageFields: Record<string, SerializedField> = {
  title: { type: 'text', required: false, unique: false, localized: false },
  slug: { type: 'slug', required: false, unique: false, localized: false },
}

describe('referrer labels', () => {
  const ref = { type: 'pages', id: 'p1', fields: ['body'] }

  const names = { single: false, label: 'Page', untitled: 'Untitled' }

  it('uses the record title when the document is known', () => {
    expect(referrerLabel(ref, { title: 'Startseite' }, pageFields, names)).toBe('Startseite')
  })

  it('names the collection for a record that is not loaded and says untitled for one without a title, never its id', () => {
    expect(referrerLabel(ref, null, pageFields, names)).toBe('Page')
    expect(referrerLabel(ref, { title: '' }, pageFields, names)).toBe('Untitled')
    expect(referrerLabel({ type: 'news', id: 'n1', fields: ['body'] }, { title: 'x' }, undefined, names)).toBe(
      'Untitled',
    )
  })

  it('names only the collection for a single document', () => {
    expect(
      referrerLabel({ type: 'settings', id: 'singleton', fields: [] }, { title: 'x' }, pageFields, {
        single: true,
        label: 'Settings',
        untitled: 'Untitled',
      }),
    ).toBe('Settings')
  })

  it('links a single document to its collection page and any other record to its own', () => {
    const collections = [
      { name: 'settings', mode: 'single' as const },
      { name: 'pages', mode: 'multi' as const },
    ]
    expect(referrerHref({ type: 'settings', id: 'singleton', fields: [] }, collections)).toBe('/admin/settings')
    expect(referrerHref(ref, collections, '?locale=de')).toBe('/admin/pages/p1?locale=de')
  })

  it('tells a generated id from a readable name', () => {
    expect(isTechnicalId('1ee97b58-eb56-457a-aef5-5f1b1a35f36a')).toBe(true)
    expect(isTechnicalId('gone-1')).toBe(false)
    expect(isTechnicalId('400638133393')).toBe(false)
  })

  it('links to the record of its own collection', () => {
    expect(referrerPath({ type: 'news', id: 'n1', fields: ['body'] })).toBe('/admin/news/n1')
    expect(referrerKey(ref)).toBe('pages/p1')
  })

  describe('fieldPathLabel', () => {
    const hero: SerializedBlock = {
      name: 'hero',
      label: { de: 'Titelbild', en: 'Hero' },
      fields: {
        cta: {
          type: 'text',
          required: false,
          unique: false,
          localized: false,
          label: { de: 'Schaltfläche', en: 'Button' },
        },
      },
    }
    const fields: Record<string, SerializedField> = {
      body: {
        type: 'json',
        required: false,
        unique: false,
        localized: false,
        label: { de: 'Block-Struktur', en: 'Block structure' },
      },
      seo: { type: 'json', required: false, unique: false, localized: false },
      items: {
        type: 'repeater',
        required: false,
        unique: false,
        localized: false,
        label: 'Items',
        options: {
          fields: {
            caption: { type: 'text', required: false, unique: false, localized: false, label: 'Caption text' },
          },
        },
      },
    }
    const context = {
      fields,
      doc: { body: [{ type: 'text' }, { type: 'hero' }] },
      blocks: { hero },
      lang: 'de',
      t: (key: string) => key,
      fallback: 'Inhalt',
    }

    it('names a top-level field by its label', () => {
      expect(fieldPathLabel('body', context)).toBe('Block-Struktur')
    })

    it('names the block at a position and its field by their labels, not by a lookup across all blocks', () => {
      expect(fieldPathLabel('body[1].cta', context)).toBe('Block-Struktur › Titelbild › Schaltfläche')
      expect(
        fieldPathLabel('body[1].props.cta', { ...context, doc: { body: [{ type: 'text' }, { type: 'hero' }] } }),
      ).toBe('Block-Struktur › Titelbild › Schaltfläche')
      expect(fieldPathLabel('body[0].cta', context)).toBe('Block-Struktur › Cta')
    })

    it('names the inner field of a repeater by its label', () => {
      expect(fieldPathLabel('items[0].caption', context)).toBe('Items › Caption text')
    })

    it('names the sub-keys of the SEO field by their catalog names', () => {
      expect(fieldPathLabel('seo.title', context)).toBe('seo.sectionLabel › seo.metaTitle')
    })

    it('never names a field the collection does not have by its key', () => {
      expect(fieldPathLabel('legacyField', context)).toBe('Inhalt')
      expect(fieldPathLabel('body', { ...context, fields: undefined })).toBe('Inhalt')
    })
  })
})

describe('isMountReferrer', () => {
  it('is true for the mounts of the settings and for nothing else', () => {
    expect(isMountReferrer({ type: 'settings', id: 'singleton', fields: ['mounts'] })).toBe(true)
    expect(isMountReferrer({ type: 'settings', id: 'singleton', fields: ['mounts.blog'] })).toBe(true)
    expect(isMountReferrer({ type: 'settings', id: 'singleton', fields: ['navigation'] })).toBe(false)
    expect(isMountReferrer({ type: 'pages', id: 'p1', fields: ['mounts'] })).toBe(false)
  })
})

describe('referrerLocale', () => {
  const ref = { type: 'pages', id: 'p1', fields: ['body'], locales: ['de', 'fr'] }
  const configured = ['en', 'de', 'fr']

  it('opens the current content locale when the referrer uses the target there', () => {
    expect(referrerLocale(ref, 'fr', configured)).toBe('fr')
  })

  it('opens the first locale of the referrer when the current one is not among them', () => {
    expect(referrerLocale(ref, 'en', configured)).toBe('de')
    expect(referrerLocale(ref, undefined, configured)).toBe('de')
  })

  it('skips a locale the site does not configure, and opens no particular locale when none of them is', () => {
    expect(referrerLocale({ ...ref, locales: ['it', 'fr'] }, 'en', configured)).toBe('fr')
    expect(referrerLocale({ ...ref, locales: ['it'] }, 'it', configured)).toBeUndefined()
    expect(referrerLocale({ ...ref, locales: ['it', 'nl'] }, 'en', configured)).toBeUndefined()
  })

  it('opens no particular locale for a use in every locale or from a kestrel without locales', () => {
    expect(referrerLocale({ ...ref, locales: [] }, 'de', configured)).toBeUndefined()
    expect(referrerLocale({ type: 'pages', id: 'p1', fields: ['body'] }, 'de', configured)).toBeUndefined()
  })
})

describe('referrerLocalesLabel', () => {
  it('writes the locales in capitals, and nothing when there are none', () => {
    expect(referrerLocalesLabel({ type: 'pages', id: 'p1', fields: ['body'], locales: ['de', 'en'] })).toBe('DE, EN')
    expect(referrerLocalesLabel({ type: 'pages', id: 'p1', fields: ['body'], locales: [] })).toBe('')
    expect(referrerLocalesLabel({ type: 'pages', id: 'p1', fields: ['body'] })).toBe('')
  })
})
