import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { htmlToText, sourceText } from './translation-source'

const t = (key: string, params?: Record<string, unknown>) =>
  (en as Record<string, string>)[key]?.replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? '')) ?? key
const field = (type: string, options?: Record<string, unknown>) =>
  boundaryCast<SerializedField>({ type, required: false, unique: false, ...(options ? { options } : {}) }, 'json')

describe('htmlToText', () => {
  it('keeps the line breaks of paragraphs, headings and list items and drops the markup', () => {
    expect(htmlToText('<h2>Title</h2><p>One &amp; two</p><ul><li>a</li><li>b</li></ul><p>Line<br>break</p>')).toBe(
      'Title\nOne & two\na\nb\nLine\nbreak',
    )
  })
})

describe('sourceText', () => {
  it('shows a text whole, however long', () => {
    const long = 'word '.repeat(200).trim()
    expect(sourceText(t, 'en', field('text'), long)).toBe(long)
  })

  it('shows rich text as plain paragraphs', () => {
    expect(sourceText(t, 'en', field('richtext'), '<p>First</p><p>Second</p>')).toBe('First\nSecond')
  })

  it('shows a choice by its label and a boolean as yes or no', () => {
    const choice = field('choice', { choices: [{ value: 'a', label: 'Alpha' }] })
    expect(sourceText(t, 'en', choice, 'a')).toBe('Alpha')
    expect(sourceText(t, 'en', field('boolean'), true)).toBe(en['field.boolean.yes'])
  })

  it('shows the primitive parts of a record and nothing for an empty value', () => {
    expect(sourceText(t, 'en', undefined, { label: 'More', href: '/more', note: '' })).toBe('Label: More\nHref: /more')
    expect(sourceText(t, 'en', field('text'), '')).toBe('')
    expect(sourceText(t, 'en', field('text'), null)).toBe('')
  })
})
