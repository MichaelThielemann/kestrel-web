import { describe, expect, it } from 'vitest'
import type { PageTreeNode, RedirectsMatchAnswer } from '#kestrel-admin/types/api'
import { livePages, ruleNotes } from './redirect-hints'

const t = (key: string, params?: Record<string, unknown>) => `${key}:${JSON.stringify(params ?? {})}`

const tree: PageTreeNode[] = [
  { id: 'a', label: 'About', parent: null, paths: { en: '/about' }, live: { en: true } },
  { id: 'b', label: 'Draft', parent: null, paths: { en: '/draft' }, live: { en: false } },
  { id: 'c', label: 'Hidden', parent: null, paths: { en: null }, live: { en: true } },
  { id: 'd', label: 'Team', parent: 'a', paths: { en: '/about/team' }, live: { en: true } },
]

function answer(matches: RedirectsMatchAnswer['matches']): RedirectsMatchAnswer {
  return { matches, skippedRules: [] }
}

describe('redirect rule hints', () => {
  it('keeps only the pages that are live and reachable in the locale', () => {
    expect(livePages(tree, 'en')).toEqual([{ path: '/about', label: 'About' }, { path: '/about/team', label: 'Team' }])
  })

  it('words one note per row, naming the page for a single hit', () => {
    const pages = livePages(tree, 'en')
    const notes = ruleNotes(t, pages, answer([{ path: '/about', rule: { row: 2, from: '/about', to: '/x', status: 301 } }, { path: '/about/team', rule: null }]))
    expect(Object.keys(notes)).toEqual(['1'])
    expect(notes[1]).toEqual({ field: 'from', text: 'redirects.rule.coversPage:{"title":"About","path":"/about"}' })
  })

  it('counts the pages a wildcard rule covers', () => {
    const pages = livePages(tree, 'en')
    const rule = { row: 1, from: '/about/*', to: '/x', status: 301 as const }
    const notes = ruleNotes(t, pages, answer([{ path: '/about', rule }, { path: '/about/team', rule }]))
    expect(notes[0]?.text).toBe('redirects.rule.coversPages:{"n":2,"title":"About","path":"/about"}')
  })

  it('words nothing when no rule covers a page', () => {
    expect(ruleNotes(t, livePages(tree, 'en'), answer([{ path: '/about', rule: null }]))).toEqual({})
  })
})
