import { describe, expect, it } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import type { Document } from '#kestrel-admin/types/api'
import { applyRefusal, isCopyView, overlayCopy } from './working-copy'
import type { WorkingCopyView } from './working-copy'

const copy: WorkingCopyView = {
  collection: 'pages',
  documentId: 'a',
  locale: 'de',
  snapshot: { title: 'Neu', status: 'draft', body: [] },
  updatedAt: 30,
  baseUpdatedAt: 10,
  baseRevisionId: null,
  mine: true,
}
const row = boundaryCast<Document>({ id: 'a', title: 'Alt', status: 'published', updatedAt: 10, createdAt: 1 }, 'json')

describe('overlayCopy', () => {
  it('puts the copy over the entry, with the updatedAt of the copy and the status of the entry', () => {
    const shown = overlayCopy(row, copy, 'status')
    expect(shown).toMatchObject({ id: 'a', title: 'Neu', status: 'published', updatedAt: 30 })
    expect(Reflect.get(shown, 'body')).toEqual([])
  })
})

describe('isCopyView', () => {
  it('recognizes what the copy routes answer and nothing else', () => {
    expect(isCopyView(copy)).toBe(true)
    expect(isCopyView(row)).toBe(false)
    expect(isCopyView(null)).toBe(false)
  })
})

describe('applyRefusal', () => {
  it('tells the three refusals of an apply apart', () => {
    expect(applyRefusal({ code: 'CONFLICT', details: { reason: 'sameActor' } })).toBe('sameActor')
    expect(applyRefusal({ code: 'CONFLICT', details: { reason: 'stale', copy } })).toBe('copyChanged')
    expect(applyRefusal({ code: 'CONFLICT', details: { reason: 'stale', updatedAt: 40 } })).toBe('pageChanged')
    expect(
      applyRefusal({ code: 'CONFLICT', details: { reason: 'stale', updatedAt: 40, pageChanged: true, base: null } }),
    ).toBe('pageChanged')
    expect(applyRefusal({ code: 'NOT_FOUND' })).toBe('copyGone')
    expect(applyRefusal({ code: 'FORBIDDEN' })).toBeNull()
    expect(applyRefusal({ code: 'CONFLICT', details: { reason: 'workingCopy' } })).toBeNull()
  })
})
