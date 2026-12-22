import type { PageTreeNode, RedirectsMatchAnswer } from '#kestrel-admin/types/api'
import type { RowNote } from './row-notes'

export interface LivePage {
  path: string
  label: string
}

/** The pages that are live and reachable in `locale`, with their public path. */
export function livePages(tree: readonly PageTreeNode[], locale: string): LivePage[] {
  const pages: LivePage[] = []
  for (const node of tree) {
    const path = node.paths[locale]
    if (path && node.live[locale] === true) pages.push({ path, label: node.label })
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
    const text = hit.length === 1 ? t('redirects.rule.coversPage', { title: first.label, path: first.path }) : t('redirects.rule.coversPages', { n: hit.length, title: first.label, path: first.path })
    notes[row - 1] = { text, field: 'from' }
  }
  return notes
}
