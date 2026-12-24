import { describe, expect, it } from 'vitest'
import { trashComesBack, trashName, trashStatus } from './collection-trash'

const workflow = { field: 'status', live: 'published', draft: 'draft' }
const row = (id: string, kind: 'document' | 'translation', fields: Record<string, unknown>) => ({ id, kind, fields })

describe('trashStatus', () => {
  it('reads the stored status and treats a document without one as a draft', () => {
    expect(trashStatus(row('a', 'document', { status: 'published' }), workflow)).toBe('published')
    expect(trashStatus(row('a', 'document', {}), workflow)).toBe('draft')
  })

  it('knows no status for a translation that does not carry the field, or without a workflow', () => {
    expect(trashStatus(row('a', 'translation', { title: 'x' }), workflow)).toBeUndefined()
    expect(trashStatus(row('a', 'document', { status: 'published' }), undefined)).toBeUndefined()
  })
})

describe('trashComesBack', () => {
  const run = { method: 'POST', path: '/x' } as const

  it('is live without steps, and for a caller who holds a step into the live state', () => {
    expect(trashComesBack(undefined, workflow)).toBe('live')
    expect(trashComesBack([{ to: 'published', run }], workflow)).toBe('live')
    expect(trashComesBack([{ to: 'review', run }, { to: 'published', run }], workflow)).toBe('live')
  })

  it('is draft when the served steps into the live state carry no capability for the caller', () => {
    expect(trashComesBack([{ to: 'published' }, { to: 'review', run }], workflow)).toBe('draft')
  })

  it('is unknown when no served step leads into the live state', () => {
    expect(trashComesBack([{ to: 'review', run }], workflow)).toBe('unknown')
    expect(trashComesBack([], workflow)).toBe('unknown')
  })
})

describe('trashName', () => {
  const fields = { state: { type: 'choice' }, question: { type: 'text' }, slug: { type: 'slug' } }

  it('is the name the editor gave the entry, before a slug or any other text it held', () => {
    expect(trashName({ fields: { state: 'draft', slug: 'why', question: 'Why?' } }, 'Untitled', fields)).toBe('Why?')
  })

  it('falls back to what else names the entry where that field was empty', () => {
    expect(trashName({ fields: { state: 'draft', slug: 'why', question: '' } }, 'Untitled', fields)).toBe('why')
    expect(trashName({ fields: {} }, 'Untitled', fields)).toBe('Untitled')
  })
})
