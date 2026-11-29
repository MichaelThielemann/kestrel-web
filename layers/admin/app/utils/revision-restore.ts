import type { ApiErrorDetails, RestoreReport } from '#kestrel-admin/types/api'
import { slugFromWire } from './edit-form'
import { humanizeFieldName } from './humanize'
import { diffRevision } from './revision-diff'
import { isEmpty, stable } from './revision-normalize'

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
  | { kind: 'status', change: 'offline' | 'live' | 'republish' }
  | { kind: 'address', redirect: boolean, allLocales: boolean }
  | { kind: 'parent', redirect: boolean, allLocales: boolean }
  | { kind: 'shared', fields: string[] }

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
  /** Whether moving a page records a redirect. */
  redirects: boolean
}

/**
 * What restoring `snapshot` does to the saved record besides replacing its content: the status change and what it
 * publishes or takes offline, a new address, a moved parent, and fields that apply to every language. Compared with the
 * saved record, so a change the editor has not saved yet does not count.
 */
export function restoreConsequences(snapshot: Record<string, unknown> | null, baseline: RestoreBaseline): RestoreConsequence[] {
  if (snapshot === null) return []
  const { savedValues, fieldKeys, workflow } = baseline
  const comparable = fieldKeys.includes('slug') ? { ...snapshot, slug: slugFromWire(snapshot.slug, baseline.homeSlug) } : snapshot
  const unsetInBoth = (field: string) => isEmpty(comparable[field]) && stable(savedValues[field]) === stable(baseline.emptyValues[field])
  const changed = new Set(diffRevision(comparable, savedValues, fieldKeys, baseline.blocksField).fields.filter((field) => !unsetInBoth(field)))
  const consequences: RestoreConsequence[] = []

  if (workflow) {
    const saved = savedValues[workflow.field]
    const restored = comparable[workflow.field]
    const wasLive = saved === workflow.live
    const willBeLive = typeof restored === 'string' ? restored === workflow.live : wasLive
    if (wasLive || willBeLive) consequences.push({ kind: 'status', change: wasLive ? (willBeLive ? 'republish' : 'offline') : 'live' })
  }
  const everyLocale = (field: string) => baseline.sharedFields.includes(field)
  if (changed.has('slug')) consequences.push({ kind: 'address', redirect: baseline.redirects, allLocales: everyLocale('slug') })
  if (changed.has('parent')) consequences.push({ kind: 'parent', redirect: baseline.redirects, allLocales: everyLocale('parent') })
  const shared = baseline.sharedFields.filter((field) => changed.has(field) && field !== 'slug' && field !== 'parent' && field !== workflow?.field)
  if (shared.length > 0) consequences.push({ kind: 'shared', fields: shared })
  return consequences
}
