import type { PageTreeNode, RedirectsMatchAnswer } from '#kestrel-admin/types/api'
import type { SavedCorrections } from '../actions/types'
import { correctionText } from './corrections'
import { redirectRuleError } from './redirect-rule-errors'
import type { RowNote } from './row-notes'
import { causeAndFix } from './validation-text'

const PAGES_LISTED = 5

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

const describe = (page: LivePage) => (page.label === undefined ? page.path : `${page.label} (${page.path})`)

/** The note for each rule row (0-based) that the server skips or whose source redirects at least one of `pages`, from the answer to `redirects.match` for their paths. */
export function ruleNotes(
  t: Translate,
  pages: readonly LivePage[],
  answer: RedirectsMatchAnswer,
): Record<number, RowNote> {
  const notes: Record<number, RowNote> = {}
  for (const { row, field, reason, path } of answer.skippedRules) {
    const wording = redirectRuleError(t, { row, ...(field ? { field } : {}), reason, ...(path ? { path } : {}) })
    if (wording)
      notes[row - 1] = {
        text: causeAndFix(t, t('redirects.rule.skipped', { reason: wording.text }), wording.fix),
        field: field ?? 'from',
      }
  }
  const byPath = new Map<string, LivePage>()
  for (const page of pages) if (!byPath.has(page.path)) byPath.set(page.path, page)
  const byRow = new Map<number, LivePage[]>()
  const wildcard = new Set<number>()
  for (const { path, rule } of answer.matches) {
    if (!rule) continue
    const page = byPath.get(path)
    if (!page) continue
    const hit = byRow.get(rule.row)
    if (hit) hit.push(page)
    else byRow.set(rule.row, [page])
    if (rule.from.includes('*')) wildcard.add(rule.row)
  }
  for (const [row, hit] of byRow) {
    const first = hit[0]
    if (!first || notes[row - 1]) continue
    if (hit.length === 1) {
      const also = wildcard.has(row)
      const byPathKey = also ? 'redirects.rule.coversPath' : 'redirects.rule.coversPathExact'
      const byTitleKey = also ? 'redirects.rule.coversPage' : 'redirects.rule.coversPageExact'
      notes[row - 1] = {
        field: 'from',
        text:
          first.label === undefined
            ? t(byPathKey, { path: first.path })
            : t(byTitleKey, { title: first.label, path: first.path }),
      }
      continue
    }
    notes[row - 1] = {
      field: 'from',
      text: t('redirects.rule.coversPages', { n: hit.length }),
      items: hit.slice(0, PAGES_LISTED).map(describe),
      ...(hit.length > PAGES_LISTED ? { more: hit.length - PAGES_LISTED } : {}),
    }
  }
  return notes
}

/** `found` with every other rule that has a source noted as not checked against all live pages, so that a missing note never reads as "matches none". */
export function uncheckedNotes(
  t: Translate,
  rules: readonly { from?: string }[],
  found: Record<number, RowNote>,
): Record<number, RowNote> {
  const notes = { ...found }
  rules.forEach((rule, row) => {
    if (rule.from) notes[row] ??= { field: 'from', text: t('redirects.rule.unchecked') }
  })
  return notes
}

/** The row (0-based) and the address of a redirect rule that the JSON Pointer `path` names in the field `list`, which holds the rules; `null` for another value. */
export function ruleAddressAt(list: string | undefined, path: string): { row: number; field: 'from' | 'to' } | null {
  const [, name, row = '', field, ...deeper] = path.split('/')
  return name === list && /^\d+$/.test(row) && (field === 'from' || field === 'to') && deeper.length === 0
    ? { row: Number(row), field }
    : null
}

/** `found` with a note at each address of a rule in the field `list` that the last save corrected, as long as it holds what was stored. */
export function withCorrectedRules(
  t: Translate,
  lang: string | undefined,
  list: string,
  rules: readonly { from?: string; to?: string }[],
  saved: Pick<SavedCorrections, 'corrections' | 'given'> | null,
  found: Readonly<Record<number, RowNote>>,
): Record<number, readonly RowNote[]> {
  const notes: Record<number, RowNote[]> = {}
  for (const [row, note] of Object.entries(found)) notes[Number(row)] = [note]
  for (const correction of saved?.corrections.corrections ?? []) {
    const { row, field } = ruleAddressAt(list, correction.path) ?? {}
    if (
      row === undefined ||
      field === undefined ||
      correction.written === undefined ||
      rules[row]?.[field] !== correction.written
    )
      continue
    const text = correctionText(t, lang, correction, {
      kind: field,
      given: saved?.given[correction.path],
      stored: correction.written,
    })
    if (text !== null) (notes[row] ??= []).push({ field, text, tone: 'info' })
  }
  return notes
}
