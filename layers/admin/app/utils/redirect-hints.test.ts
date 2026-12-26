import { describe, expect, it } from 'vitest'
import type { PageTreeNode, RedirectsMatchAnswer } from '#kestrel-admin/types/api'
import { livePages, ruleNotes } from './redirect-hints'
import { causeAndFix } from './validation-text'

const t = (key: string, params?: Record<string, unknown>) => `${key}:${JSON.stringify(params ?? {})}`

const tree: PageTreeNode[] = [
  { id: 'a', label: 'About', parent: null, paths: { en: '/about', fr: '/fr/about' }, live: { en: true, fr: true } },
  { id: 'b', label: 'Draft', parent: null, paths: { en: '/draft' }, live: { en: false } },
  { id: 'c', label: 'Hidden', parent: null, paths: { en: null }, live: { en: true } },
  { id: 'd', label: 'Team', parent: 'a', paths: { en: '/about/team' }, live: { en: true } },
]

function answer(matches: RedirectsMatchAnswer['matches']): RedirectsMatchAnswer {
  return { matches, skippedRules: [] }
}

describe('redirect rule hints', () => {
  it('keeps only the pages that are live and reachable, with a title only in the primary locale', () => {
    expect(livePages(tree, 'en')).toEqual([{ path: '/about', label: 'About' }, { path: '/fr/about' }, { path: '/about/team', label: 'Team' }])
  })

  it('words one note per row, naming the page for a single hit', () => {
    const pages = livePages(tree, 'en')
    const notes = ruleNotes(t, pages, answer([{ path: '/about', rule: { row: 2, from: '/about', to: '/x', status: 301 } }, { path: '/about/team', rule: null }]))
    expect(Object.keys(notes)).toEqual(['1'])
    expect(notes[1]).toEqual({ field: 'from', text: 'redirects.rule.coversPageExact:{"title":"About","path":"/about"}' })
  })

  it.each([
    ['an exact source', '/about', 'redirects.rule.coversPageExact'],
    ['a wildcard that matches one page', '/about*', 'redirects.rule.coversPage'],
  ])('says "also" about a single page only for a wildcard: %s', (_name, from, key) => {
    const notes = ruleNotes(t, livePages(tree, 'en'), answer([{ path: '/about', rule: { row: 1, from, to: '/x', status: 301 } }]))
    expect(notes[0]?.text).toBe(`${key}:{"title":"About","path":"/about"}`)
  })

  it('counts the pages a wildcard rule covers', () => {
    const pages = livePages(tree, 'en')
    const rule = { row: 1, from: '/about/*', to: '/x', status: 301 as const }
    const notes = ruleNotes(t, pages, answer([{ path: '/about', rule }, { path: '/about/team', rule }]))
    expect(notes[0]).toEqual({ field: 'from', text: 'redirects.rule.coversPages:{"n":2}', items: ['About (/about)', 'Team (/about/team)'] })
  })

  it('lists at most five pages of a wildcard rule and counts the rest', () => {
    const many: PageTreeNode[] = Array.from({ length: 8 }, (_, n) => ({ id: `p${n}`, label: `Page ${n}`, parent: null, paths: { en: `/s/${n}` }, live: { en: true } }))
    const rule = { row: 1, from: '/s/*', to: '/x', status: 301 as const }
    const notes = ruleNotes(t, livePages(many, 'en'), answer(many.map((_, n) => ({ path: `/s/${n}`, rule }))))
    expect(notes[0]?.items).toHaveLength(5)
    expect(notes[0]?.more).toBe(3)
  })

  it('words a skipped rule by its reason instead of a covered page', () => {
    const skipped: RedirectsMatchAnswer = { matches: [], skippedRules: [{ row: 2, field: 'from', reason: 'blank' }] }
    const notes = ruleNotes(t, livePages(tree, 'en'), skipped)
    expect(Object.keys(notes)).toEqual(['1'])
    expect(notes[1]?.field).toBe('from')
    expect(notes[1]?.text).toBe(causeAndFix(t, t('redirects.rule.skipped', { reason: t('redirects.reason.from.blank') }), t('redirects.reason.blank.fix')))
  })

  it('words a page without a title by its path, never by its id', () => {
    const pages = livePages(tree, 'en')
    const notes = ruleNotes(t, pages, answer([{ path: '/fr/about', rule: { row: 1, from: '/fr/*', to: '/x', status: 301 } }]))
    expect(notes[0]?.text).toBe('redirects.rule.coversPath:{"path":"/fr/about"}')
  })

  it('words nothing when no rule covers a page', () => {
    expect(ruleNotes(t, livePages(tree, 'en'), answer([{ path: '/about', rule: null }]))).toEqual({})
  })
})
