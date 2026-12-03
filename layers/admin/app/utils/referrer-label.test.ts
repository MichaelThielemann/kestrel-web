import { describe, it, expect } from 'vitest'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { fieldPathLabel, isTechnicalId, referrerHref, referrerLabel, referrerPath, referrerKey } from './referrer-label'

const pageFields: Record<string, SerializedField> = {
  title: { type: 'text', required: false, unique: false, localized: false },
  slug: { type: 'slug', required: false, unique: false, localized: false },
}

describe('referrer labels', () => {
  const ref = { type: 'pages', id: 'p1', field: 'body' }

  const names = { single: false, label: 'Page', untitled: 'Untitled' }

  it('uses the record title when the document is known', () => {
    expect(referrerLabel(ref, { title: 'Startseite' }, pageFields, names)).toBe('Startseite')
  })

  it('names the collection for a record that is not loaded and says untitled for one without a title, never its id', () => {
    expect(referrerLabel(ref, null, pageFields, names)).toBe('Page')
    expect(referrerLabel(ref, { title: '' }, pageFields, names)).toBe('Untitled')
    expect(referrerLabel({ type: 'news', id: 'n1', field: 'body' }, { title: 'x' }, undefined, names)).toBe('Untitled')
  })

  it('names only the collection for a single document', () => {
    expect(referrerLabel({ type: 'settings', id: 'singleton', field: '' }, { title: 'x' }, pageFields, { single: true, label: 'Settings', untitled: 'Untitled' })).toBe('Settings')
  })

  it('links a single document to its collection page and any other record to its own', () => {
    const collections = [{ name: 'settings', mode: 'single' as const }, { name: 'pages', mode: 'multi' as const }]
    expect(referrerHref({ type: 'settings', id: 'singleton', field: '' }, collections)).toBe('/admin/settings')
    expect(referrerHref(ref, collections, '?locale=de')).toBe('/admin/pages/p1?locale=de')
  })

  it('tells a generated id from a readable name', () => {
    expect(isTechnicalId('1ee97b58-eb56-457a-aef5-5f1b1a35f36a')).toBe(true)
    expect(isTechnicalId('gone-1')).toBe(false)
  })

  it('links to the record of its own collection', () => {
    expect(referrerPath({ type: 'news', id: 'n1', field: 'body' })).toBe('/admin/news/n1')
    expect(referrerKey(ref)).toBe('pages/p1')
  })

  it('names the field of a record by its label, the way the editor does, and never by its key', () => {
    const fields: Record<string, SerializedField> = {
      body: { type: 'json', required: false, unique: false, localized: false, label: { de: 'Block-Struktur', en: 'Block structure' } },
      seo: { type: 'json', required: false, unique: false, localized: false },
    }
    expect(fieldPathLabel('body', fields, 'de', 'Inhalt')).toBe('Block-Struktur')
    expect(fieldPathLabel('body[2].call_to_action', fields, 'en', 'Content')).toBe('Block structure › Call to action')
    expect(fieldPathLabel('seo', fields, 'de', 'Inhalt')).toBe('Seo')
    expect(fieldPathLabel('legacyField', fields, 'de', 'Inhalt')).toBe('Inhalt')
    expect(fieldPathLabel('body', undefined, 'de', 'Inhalt')).toBe('Inhalt')
  })
})
