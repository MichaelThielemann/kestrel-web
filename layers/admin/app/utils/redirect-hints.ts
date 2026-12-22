import type { PageTreeNode, RedirectsMatchAnswer } from '#kestrel-admin/types/api'
import type { RowNote } from './row-notes'

export interface LivePage {
  path: string
  /** The page's title; absent where the tree knows it only by id, which is every locale but the primary one. */
  label?: string
}

/** The pages that are live and reachable in any locale, with their public path; the title is the tree's label in the primary locale. */
export function livePages(tree: readonly PageTreeNode[], primary: string): LivePage[] {
  const pages: LivePage[] = []
  for (const node of tree) {
    for (const [locale, path] of Object.entries(node.paths)) {
      if (path && node.live[locale] === true) pages.push(locale === primary ? { path, label: node.label } : { path })
    }
  }
  return pages
}

type Translate = (key: string, params?: Record<string, unknown>) => string

/** The note for each rule row (0-based) whose source redirects at least one of `pages`, from the answer to `redirects.match` for their paths. */
export function ruleNotes(t: Translate, pages: readonly LivePage[], answer: RedirectsMatchAnswer): Record<number, RowNote> {
  const byRow = new Map<number, LivePage[]>()
  for (const { path, rule } of answer.matches) {
    const page = pages.find((p) => p.path === path)
    if (!rule || !page) continue
    byRow.set(rule.row, [...(byRow.get(rule.row) ?? []), page])
  }
  const notes: Record<number, RowNote> = {}
  for (const [row, hit] of byRow) {
    const first = hit[0]
    if (!first) continue
    const params = { n: hit.length, title: first.label ?? first.path, path: first.path }
    const titled = first.label !== undefined
    const key = hit.length === 1
      ? (titled ? 'redirects.rule.coversPage' : 'redirects.rule.coversPath')
      : (titled ? 'redirects.rule.coversPages' : 'redirects.rule.coversPaths')
    const text = t(key, params)
    notes[row - 1] = { text, field: 'from' }
  }
  return notes
}
