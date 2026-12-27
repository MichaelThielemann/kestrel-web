import { describe, expect, it } from 'vitest'
import { fieldComponents, registerFieldComponent } from './field-registry'
import type { FieldDef } from '#kestrel-admin/types/kestrel'
import { rowHeading, rowSummary, rowTitle } from './row-title'

const fields: Record<string, FieldDef> = {
  count: { type: 'number' },
  heading: { type: 'text' },
  body: { type: 'richtext' },
}

describe('rowTitle', () => {
  it('takes the first text-like field that holds text', () => {
    expect(rowTitle(fields, { count: 3, heading: '  Twelve   years ', body: '<p>more</p>' })).toBe('Twelve years')
  })

  it('reads rich text as words, whatever element it starts with', () => {
    expect(rowTitle(fields, { heading: '', body: '<pre><code>a &amp; b</code></pre>' })).toBe('a & b')
  })

  it('is empty when no text-like field holds text', () => {
    expect(rowTitle(fields, { count: 3, heading: '   ', body: '<p></p>' })).toBe('')
  })

  it('leaves out a field the row hides', () => {
    const conditional: Record<string, FieldDef> = {
      kind: { type: 'boolean' },
      secret: { type: 'text', condition: { field: 'kind', is: true } },
      name: { type: 'text' },
    }
    expect(rowTitle(conditional, { kind: false, secret: 'hidden words', name: 'Shown' })).toBe('Shown')
  })
})

describe('rowSummary', () => {
  const rule: Record<string, FieldDef> = {
    from: { type: 'text' },
    to: { type: 'text' },
    status: { type: 'choice', options: { choices: [] } },
  }

  it('is the next filled field after the one the title comes from', () => {
    expect(rowSummary(rule, { from: '/old', to: '/new', status: '301' })).toEqual({ kind: 'text', text: '/new' })
    expect(rowSummary(rule, { from: '', to: '/new', status: '301' })).toBeNull()
  })

  it('gives rich text as words, a media field by its ids and a link by its value', () => {
    const fields: Record<string, FieldDef> = {
      name: { type: 'text' },
      body: { type: 'richtext' },
      image: { type: 'media' },
      link: { type: 'link' },
    }
    expect(rowSummary(fields, { name: 'A', body: '<p>Two <em>words</em></p>' })).toEqual({
      kind: 'text',
      text: 'Two words',
    })
    expect(rowSummary(fields, { name: 'A', body: '', image: 'm1' })).toEqual({ kind: 'media', ids: ['m1'] })
    expect(
      rowSummary(fields, { name: 'A', image: [], link: { type: 'external', url: 'https://example.com' } }),
    ).toEqual({ kind: 'link', link: { type: 'external', url: 'https://example.com' } })
  })

  it('takes a media or link field that stands before the title, and not twice the file that names a row without one', () => {
    const fields: Record<string, FieldDef> = { image: { type: 'media' }, caption: { type: 'text' } }
    expect(rowSummary(fields, { image: 'm1', caption: 'A' })).toEqual({ kind: 'media', ids: ['m1'] })
    expect(rowSummary(fields, { image: ['m1', 'm2'], caption: '' })).toBeNull()
  })

  it('takes nothing from a hidden field or from a field with an editor of its own', () => {
    registerFieldComponent('passphrase', {})
    const fields: Record<string, FieldDef> = {
      name: { type: 'text' },
      secret: { type: 'passphrase', storageType: 'text' },
      off: { type: 'text', condition: { field: 'name', is: 'other' } },
      plain: { type: 'headline', storageType: 'text' },
    }
    const row = { name: 'A', secret: 'do not show', off: 'nor this', plain: 'shown' }
    expect(rowSummary(fields, row)).toEqual({ kind: 'text', text: 'shown' })
    expect(rowTitle(fields, { ...row, name: '' })).toBe('shown')
    delete fieldComponents.passphrase
  })
})

describe('rowHeading', () => {
  const fields: Record<string, FieldDef> = {
    name: { type: 'text' },
    status: {
      type: 'choice',
      default: '301',
      options: {
        choices: [
          { value: '301', label: 'Permanent' },
          { value: '410', label: { en: 'Gone', de: 'Entfernt' } },
        ],
      },
    },
    year: { type: 'number' },
    image: { type: 'media' },
  }

  it('is the text the row holds', () => {
    expect(rowHeading(fields, { name: 'About', status: '410', year: 7 }, 'en')).toEqual({ kind: 'text', text: 'About' })
  })

  it('without text is the first choice or number that differs from its default', () => {
    expect(rowHeading(fields, { status: '410', year: 7 }, 'de')).toEqual({ kind: 'text', text: 'Entfernt' })
    expect(rowHeading(fields, { status: '301', year: 1248 }, 'de')).toEqual({ kind: 'text', text: '1.248' })
  })

  it('else is a file, else nothing', () => {
    expect(rowHeading(fields, { status: '301', image: 'm1' }, 'en')).toEqual({ kind: 'media', ids: ['m1'] })
    expect(rowHeading(fields, { status: '301' }, 'en')).toBeNull()
  })
})
