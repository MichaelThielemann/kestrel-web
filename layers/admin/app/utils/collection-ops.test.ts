import { describe, it, expect } from 'vitest'
import { buildDeleteReport } from './collection-ops'

describe('buildDeleteReport self references', () => {
  it('ignores a reference of a record to itself and counts one from a selected record that stays', () => {
    const refs = new Map([
      ['a', [{ type: 'pages', id: 'a', field: 'body' }, { type: 'pages', id: 'b', field: 'body' }, { type: 'pages', id: 'z', field: 'body' }]],
      ['b', [{ type: 'media', id: 'a', field: 'image' }]],
    ])
    const report = buildDeleteReport(['a', 'b'], refs, true, 'pages')
    expect(report.referenced).toEqual([{ id: 'a', referrers: 2 }, { id: 'b', referrers: 1 }])
    expect(report.references).toEqual([{ type: 'pages', id: 'b', field: 'body' }, { type: 'pages', id: 'z', field: 'body' }, { type: 'media', id: 'a', field: 'image' }])
  })

  it('keeps every reference when no collection is given', () => {
    const refs = new Map([['a', [{ type: 'pages', id: 'a', field: 'body' }]]])
    expect(buildDeleteReport(['a'], refs, true).referencedCount).toBe(1)
  })

  it('skips the reference check for a collection without a referrers route', () => {
    const report = buildDeleteReport(['a'], new Map(), false, 'news', false)
    expect(report).toMatchObject({ checked: false, verifiable: false })
  })

  it('reports unverified references when the referrers route fails', () => {
    const report = buildDeleteReport(['a'], new Map(), false, 'pages', true)
    expect(report).toMatchObject({ checked: false, verifiable: true })
  })
})

describe('buildDeleteReport for entries that refer to each other', () => {
  const by = (id: string) => ({ type: 'pages', id, field: 'parent' })

  it('counts a selected referrer that can be deleted as no obstacle', () => {
    const report = buildDeleteReport(['parent', 'child'], new Map([['parent', [by('child')]]]), true, 'pages')
    expect(report).toMatchObject({ count: 2, referencedCount: 0, references: [] })
  })

  it('keeps an entry whose selected referrer stays', () => {
    const refs = new Map([['parent', [by('child')]], ['child', [by('outside')]]])
    const report = buildDeleteReport(['parent', 'child', 'free'], refs, true, 'pages')
    expect(report.referenced.map((r) => r.id)).toEqual(['parent', 'child'])
    expect(report.references).toEqual([by('child'), by('outside')])
  })

  it('keeps every entry of a cycle', () => {
    const refs = new Map([['a', [by('b')]], ['b', [by('a')]]])
    expect(buildDeleteReport(['a', 'b'], refs, true, 'pages').referencedCount).toBe(2)
  })
})
