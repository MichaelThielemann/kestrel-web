import { describe, expect, it } from 'vitest'
import { isStaleConflict, ownVersionOver, planRebase, sameFieldValue, withExpectedUpdatedAt, type RebaseInput } from './save-conflict'

const FIELDS = ['title', 'teaser', 'status', 'body', 'blockAliases']

function input(over: Partial<RebaseInput>): RebaseInput {
  const baseline = { title: 'Old', teaser: 'Short', status: 'draft', body: [{ id: 'b1', type: 'text' }], blockAliases: { de: { b1: 'intro' } } }
  return { fieldKeys: FIELDS, baseline, values: { ...baseline }, stored: { ...baseline }, blocksField: 'body', locale: 'de', ...over }
}

describe('planRebase', () => {
  it('merges without keeping anything when the form holds no edits', () => {
    expect(planRebase(input({ stored: { title: 'Theirs', teaser: 'Short', status: 'draft', body: [], blockAliases: {} } }))).toEqual({ kind: 'merge', keep: {} })
  })

  it('keeps the own edit of a field the other side left alone, and takes the other side\'s edit of another field', () => {
    const plan = planRebase(input({
      values: { title: 'Mine', teaser: 'Short', status: 'draft', body: [{ id: 'b1', type: 'text' }], blockAliases: { de: { b1: 'intro' } } },
      stored: { title: 'Old', teaser: 'Theirs', status: 'draft', body: [{ id: 'b1', type: 'text' }], blockAliases: { de: { b1: 'intro' } } },
    }))
    expect(plan).toEqual({ kind: 'merge', keep: { title: 'Mine' } })
  })

  it('merges a field both sides set to the same value', () => {
    const plan = planRebase(input({
      values: { title: 'Same', teaser: 'Short', status: 'draft', body: [{ id: 'b1', type: 'text' }], blockAliases: { de: { b1: 'intro' } } },
      stored: { title: 'Same', teaser: 'Short', status: 'draft', body: [{ id: 'b1', type: 'text' }], blockAliases: { de: { b1: 'intro' } } },
    }))
    expect(plan).toEqual({ kind: 'merge', keep: { title: 'Same' } })
  })

  it('lists a field both sides changed to different values as an overlap and still keeps the other own edits', () => {
    const plan = planRebase(input({
      values: { title: 'Mine', teaser: 'Mine too', status: 'draft', body: [{ id: 'b1', type: 'text' }], blockAliases: { de: { b1: 'intro' } } },
      stored: { title: 'Theirs', teaser: 'Short', status: 'draft', body: [{ id: 'b1', type: 'text' }], blockAliases: { de: { b1: 'intro' } } },
    }))
    expect(plan).toEqual({ kind: 'overlap', keep: { teaser: 'Mine too' }, fields: ['title'], blocks: false })
  })

  it('marks blocks changed on both sides as a blocks overlap, never as a field to choose', () => {
    const plan = planRebase(input({
      values: { title: 'Old', teaser: 'Short', status: 'draft', body: [{ id: 'b1', type: 'text' }, { id: 'b2', type: 'text' }], blockAliases: { de: { b1: 'intro' } } },
      stored: { title: 'Old', teaser: 'Short', status: 'draft', body: [], blockAliases: { de: { b1: 'intro' } } },
    }))
    expect(plan).toEqual({ kind: 'overlap', keep: {}, fields: [], blocks: true })
  })

  it('compares block aliases only for the locale being edited and keeps the other locale\'s stored aliases', () => {
    const plan = planRebase(input({
      values: { title: 'Old', teaser: 'Short', status: 'draft', body: [{ id: 'b1', type: 'text' }], blockAliases: { de: { b1: 'start' } } },
      stored: { title: 'Old', teaser: 'Short', status: 'draft', body: [{ id: 'b1', type: 'text' }], blockAliases: { de: { b1: 'intro' }, en: { x1: 'top' } } },
    }))
    expect(plan).toEqual({ kind: 'merge', keep: { blockAliases: { de: { b1: 'start' }, en: { x1: 'top' } } } })
  })

  it('counts aliases of the same locale changed on both sides as a blocks overlap', () => {
    const plan = planRebase(input({
      values: { title: 'Old', teaser: 'Short', status: 'draft', body: [{ id: 'b1', type: 'text' }], blockAliases: { de: { b1: 'start' } } },
      stored: { title: 'Old', teaser: 'Short', status: 'draft', body: [{ id: 'b1', type: 'text' }], blockAliases: { de: { b1: 'top' } } },
    }))
    expect(plan).toMatchObject({ kind: 'overlap', fields: [], blocks: true })
  })
})

describe('sameFieldValue', () => {
  it('compares the block aliases of the edited locale only, and every other field as a whole', () => {
    const aliases = (de: string, en: string) => ({ de: { b1: de }, en: { b1: en } })
    expect(sameFieldValue('blockAliases', aliases('Intro', 'Intro'), aliases('Intro', 'Opening'), 'de')).toBe(true)
    expect(sameFieldValue('blockAliases', aliases('Intro', 'Intro'), aliases('Intro', 'Opening'), 'en')).toBe(false)
    expect(sameFieldValue('title', { de: 'a' }, { de: 'b' }, 'en')).toBe(false)
  })
})

describe('ownVersionOver', () => {
  it('puts the own blocks, the own aliases of the edited locale and the own overlapping fields over the stored record', () => {
    const stored = { row: { id: 'p', createdAt: 1, updatedAt: 9 }, updatedAt: 9, values: { title: 'Theirs', body: ['theirs'], blockAliases: { de: { b1: 'Ihr' }, en: { b1: 'Theirs' } } } }
    const conflict = { kind: 'overlap' as const, stored, keep: { slug: 'mine' }, fields: ['title'], blocks: true }
    const values = { title: 'Mine', body: ['mine'], slug: 'mine', blockAliases: { de: { b1: 'Meins' }, en: { b1: 'Old' } } }

    expect(ownVersionOver(conflict, values, 'body', 'de')).toEqual({
      slug: 'mine',
      title: 'Mine',
      body: ['mine'],
      blockAliases: { de: { b1: 'Meins' }, en: { b1: 'Theirs' } },
    })
  })
})

describe('isStaleConflict', () => {
  it('recognizes only a conflict whose reason is stale', () => {
    expect(isStaleConflict({ code: 'CONFLICT', details: { reason: 'stale' } })).toBe(true)
    expect(isStaleConflict({ code: 'CONFLICT', details: { reason: 'exists' } })).toBe(false)
    expect(isStaleConflict({ code: 'CONFLICT' })).toBe(false)
    expect(isStaleConflict({ code: 'VALIDATION', details: { reason: 'stale' } })).toBe(false)
    expect(isStaleConflict(null)).toBe(false)
  })
})

describe('withExpectedUpdatedAt', () => {
  it('adds the token to the query, and leaves the query as it is without one', () => {
    expect(withExpectedUpdatedAt({ locale: 'de' }, 5)).toEqual({ locale: 'de', expectedUpdatedAt: 5 })
    expect(withExpectedUpdatedAt(undefined, 0)).toEqual({ expectedUpdatedAt: 0 })
    expect(withExpectedUpdatedAt({ locale: 'de' }, null)).toEqual({ locale: 'de' })
    expect(withExpectedUpdatedAt(undefined, null)).toBeUndefined()
  })
})
