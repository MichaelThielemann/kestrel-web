import { describe, expect, it } from 'vitest'
import { trashStatus } from './collection-trash'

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
