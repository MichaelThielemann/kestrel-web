import { describe, expect, it } from 'vitest'
import { originKind, originsForSave, storedOriginsOf } from './text-origin'

const TAKEN = { text: 'A harbour at dawn', tool: 'Test tool', model: 'model-1' }
const STORED = { kind: 'ai', tool: 'Stored tool', model: 'model-0' } as const

describe('origins saved with changed texts', () => {
  it('records a suggestion taken over unchanged as ai', () => {
    expect(originsForSave({ alt: 'A harbour at dawn' }, { alt: TAKEN }, {})).toEqual({
      alt: { kind: 'ai', tool: 'Test tool', model: 'model-1' },
    })
  })

  it('records a suggestion an editor changed afterwards as mixed', () => {
    expect(originsForSave({ alt: 'A harbour at dawn, seen from the pier' }, { alt: TAKEN }, {})).toEqual({
      alt: { kind: 'mixed', tool: 'Test tool', model: 'model-1' },
    })
  })

  it('keeps the tool and model of a stored origin when an editor changes that text', () => {
    expect(originsForSave({ description: 'Rewritten' }, {}, { description: STORED })).toEqual({
      description: { kind: 'mixed', tool: 'Stored tool', model: 'model-0' },
    })
  })

  it('prefers a suggestion taken now over the stored origin', () => {
    expect(originsForSave({ alt: 'A harbour at dawn' }, { alt: TAKEN }, { alt: STORED })).toEqual({
      alt: { kind: 'ai', tool: 'Test tool', model: 'model-1' },
    })
  })

  it('records nothing for a text written by hand, a cleared text or a text that did not change', () => {
    expect(originsForSave({ alt: 'By hand', title: null }, { title: TAKEN }, { alt: null })).toEqual({})
    expect(originsForSave({}, { alt: TAKEN }, { alt: STORED })).toEqual({})
  })
})

describe('originKind', () => {
  const stored = { kind: 'ai' as const, tool: 'Tool', model: 'm-1' }
  const taken = { text: 'A boat', tool: 'Tool', model: 'm-1' }

  it('marks a taken suggestion as ai until its text differs, then as mixed', () => {
    expect(originKind('A boat', taken, null, null)).toBe('ai')
    expect(originKind('A red boat', taken, null, null)).toBe('mixed')
    expect(originKind('A boat ', taken, null, null)).toBe('mixed')
  })

  it('keeps the stored kind for a text left as it was loaded and turns an edited one mixed', () => {
    expect(originKind('A boat', undefined, stored, 'A boat')).toBe('ai')
    expect(originKind('A red boat', undefined, stored, 'A boat')).toBe('mixed')
    expect(originKind(' A boat', undefined, stored, 'A boat')).toBe('mixed')
  })

  it('has no mark for an empty text or one without an origin', () => {
    expect(originKind('  ', taken, stored, 'A boat')).toBeNull()
    expect(originKind('Written by hand', undefined, null, null)).toBeNull()
  })
})

describe('storedOriginsOf', () => {
  it('reads an item without textOrigin as unmarked', () => {
    expect(storedOriginsOf({})).toEqual({ alt: null, title: null, description: null })
    expect(
      storedOriginsOf({ textOrigin: { alt: { kind: 'mixed', tool: 'T', model: 'm' }, title: null, description: null } })
        .alt,
    ).toEqual({ kind: 'mixed', tool: 'T', model: 'm' })
  })
})
