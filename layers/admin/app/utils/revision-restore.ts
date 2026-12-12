import type { ApiErrorDetails, BlockNode, RestoreReport } from '#kestrel-admin/types/api'
import { slugFromWire } from './edit-form'
import { humanizeFieldName } from './humanize'
import { diffRevision } from './revision-diff'
import { visibilityChanges } from './revision-block-diff'
import { asBlocks } from './revision-normalize'

export function fieldNames(fields: readonly string[] | undefined, labels: Record<string, string>): string[] {
  return (fields ?? []).map((field) => labels[field] ?? humanizeFieldName(field))
}

export function hasRestoreGap(report: RestoreReport | undefined): boolean {
  return (report?.dropped.length ?? 0) > 0 || (report?.missing.length ?? 0) > 0
}

export function restoreProblems(details: ApiErrorDetails | undefined, labels: Record<string, string>): string[] {
  const lines: string[] = []
  for (const entry of details?.fields ?? []) {
    lines.push(`${labels[entry.field] ?? humanizeFieldName(entry.field)}: ${entry.message}`)
  }
  for (const problem of details?.problems ?? []) {
    lines.push(problem.path ? `${problem.path}: ${problem.message}` : problem.message)
  }
  for (const ref of details?.refs ?? []) {
    lines.push(`${labels[ref.field] ?? humanizeFieldName(ref.field)}: ${ref.to}/${ref.id}`)
  }
  return lines
}

export type RestoreConsequence =
  | { kind: 'status', change: 'offline' | 'live' | 'republish', allLocales: boolean, files: boolean }
  | { kind: 'address', from: string, to: string, allLocales: boolean, redirect: boolean }
  | { kind: 'parent', allLocales: boolean, redirect: boolean }
  | { kind: 'shared', fields: string[] }
  | { kind: 'hidden' | 'shown', blocks: BlockNode[] }

/** The saved record and the settings of its collection that decide what restoring a version changes beyond its content. */
export interface RestoreBaseline {
  /** The saved record in the editor's form, not the editor's current content. */
  savedValues: Record<string, unknown>
  fieldKeys: readonly string[]
  /** What the editor holds for a field the record has no value for, which is not always an empty value (a colour field, a default). */
  emptyValues: Record<string, unknown>
  blocksField: string
  workflow: { field: string, live: string } | undefined
  homeSlug: string
  /** The fields a restore of one language writes for every language. */
  sharedFields: readonly string[]
  /** Whether moving a live page records a redirect. */
  redirects: boolean
  /** Whether the pages are delivered as files, which a page going offline removes. */
  delivery: boolean
}

const pathOf = (slug: unknown): string => `/${typeof slug === 'string' ? slug : ''}`

/**
 * What restoring `snapshot` does to the saved record besides replacing its content: the status change and what it
 * publishes or takes offline, a new address, a moved parent, fields that apply to every language, and the blocks that
 * visitors see again or no longer see. Compared with the
 * saved record, so a change the editor has not saved yet does not count. A redirect is promised only for a page that is
 * live before and after the restore.
 */
export function restoreConsequences(snapshot: Record<string, unknown> | null, baseline: RestoreBaseline): RestoreConsequence[] {
  if (snapshot === null) return []
  const { savedValues, fieldKeys, workflow } = baseline
  const comparable = fieldKeys.includes('slug') ? { ...snapshot, slug: slugFromWire(snapshot.slug, baseline.homeSlug) } : snapshot
  const changed = new Set(diffRevision(comparable, savedValues, fieldKeys, baseline.blocksField, undefined, baseline.emptyValues).fields)
  const everyLocale = (field: string) => baseline.sharedFields.includes(field)
  const consequences: RestoreConsequence[] = []

  let wasLive = true
  let willBeLive = true
  if (workflow) {
    const restored = comparable[workflow.field]
    wasLive = savedValues[workflow.field] === workflow.live
    willBeLive = typeof restored === 'string' ? restored === workflow.live : wasLive
    if (wasLive || willBeLive) {
      const change = wasLive ? (willBeLive ? 'republish' : 'offline') : 'live'
      consequences.push({ kind: 'status', change, allLocales: everyLocale(workflow.field), files: baseline.delivery && change === 'offline' })
    }
  }
  const redirect = baseline.redirects && wasLive && willBeLive
  if (changed.has('slug')) {
    consequences.push({ kind: 'address', from: pathOf(savedValues.slug), to: pathOf(comparable.slug), allLocales: everyLocale('slug'), redirect })
  }
  if (changed.has('parent')) consequences.push({ kind: 'parent', allLocales: everyLocale('parent'), redirect })
  const shared = baseline.sharedFields.filter((field) => changed.has(field) && field !== 'slug' && field !== 'parent' && field !== workflow?.field)
  if (shared.length > 0) consequences.push({ kind: 'shared', fields: shared })
  if (baseline.blocksField !== '') {
    const turned = visibilityChanges(asBlocks(savedValues[baseline.blocksField]), asBlocks(comparable[baseline.blocksField]))
    if (turned.shown.length > 0) consequences.push({ kind: 'shown', blocks: turned.shown })
    if (turned.hidden.length > 0) consequences.push({ kind: 'hidden', blocks: turned.hidden })
  }
  return consequences
}
