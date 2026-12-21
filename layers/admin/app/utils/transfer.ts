import type { Translate } from '../actions/types'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'

export type TransferPhase = 'uploading' | 'uploaded' | 'staging' | 'staged' | 'failed' | 'checking' | 'checked' | 'importing' | 'relinking' | 'exporting' | 'packing' | 'finished' | 'cancelled'
export type TransferMode = 'migration' | 'import'
export type TransferConflictMode = 'skip' | 'overwrite' | 'stop'

/** Why the server refused a transfer file or stopped an export. */
export interface TransferRefusal {
  reason: string
  message?: string
  member?: string
  limit?: string
}

/** How many entries a staged file holds per area; `content` per collection. */
export interface TransferCounts {
  content: Record<string, number>
  media: number
  framing: number
  users: number
}

/** A transfer job as the job routes answer it. */
export interface TransferJob {
  id: string
  kind: 'import' | 'export'
  phase: TransferPhase
  size: number
  received: number
  parts: number
  failure: TransferRefusal | null
  counts: TransferCounts | null
  mode: TransferMode | null
  conflictMode: TransferConflictMode | null
  includeBroken: boolean
  removeHiddenBlocks: boolean
  omitHiddenBlocks: boolean
  hiddenBlocks: Record<string, number> | null
  wave: number | null
  summary: Record<string, Record<string, number>> | null
  finishedAt: number | null
  expiresAt?: number
  progress?: { total: number, settled: number }
}

/** A line of the report a step adds for what it did not take from the file. */
export interface TransferNote {
  reason: string
  locale?: string
  field?: string
  value?: string
  written?: string
}

/** One entry of a job's report. */
export interface TransferReportItem {
  entry: number
  area: string
  collection: string | null
  locale: string | null
  label: string | null
  check: string | null
  outcome: string | null
  reason: string | null
  failure: { code: string, reason?: string } | null
  notes: TransferNote[]
  problems: {
    missing?: unknown[]
    broken?: unknown[]
    cycle?: string[]
    hiddenBlocks?: { field: string, count: number | null }[]
  }
}

export interface TransferReportPage {
  items: TransferReportItem[]
  total: number
}

const RUNNING: readonly TransferPhase[] = ['staging', 'checking', 'importing', 'relinking', 'exporting', 'packing']

export const isTransferRunning = (phase: TransferPhase): boolean => RUNNING.includes(phase)

/** The summary key of a content collection, as the module counts it. */
export const contentArea = (collection: string): string => `content.${collection}`

/** The area a member of the transfer file holds: `content/pages.jsonl` holds `content.pages`. */
export function memberArea(member: string): string {
  const content = /^content\/(.+)\.jsonl$/.exec(member)
  if (content?.[1] !== undefined) return contentArea(content[1])
  return member.replace(/\.jsonl$/, '')
}

/** What an area is called in the admin language: a collection by its plural label, the other areas by their own word. */
export function transferAreaLabel(area: string, collections: readonly Pick<AdminCollection, 'name' | 'label'>[], t: Translate, lang: string): string {
  if (area.startsWith('content.')) {
    const name = area.slice('content.'.length)
    const collection = collections.find((entry) => entry.name === name)
    return resolveLocalized(collection?.label?.plural, lang) ?? resolveLocalized(collection?.label?.singular, lang) ?? humanizeFieldName(name)
  }
  return t(`transfer.area.${area}`)
}

/** The areas of a summary in the order the page lists them: content first, then media, framing, media texts, users and account states. */
export function summaryAreas(summary: Record<string, Record<string, number>> | null): string[] {
  const order = ['media', 'framing', 'details', 'users', 'flag']
  const areas = Object.keys(summary ?? {})
  return [...areas.filter((area) => area.startsWith('content.')).sort(), ...order.filter((area) => areas.includes(area))]
}

/** The sum of one status or outcome over every area of a summary. */
export function summaryTotal(summary: Record<string, Record<string, number>> | null, ...keys: string[]): number {
  return Object.values(summary ?? {}).reduce((sum, counts) => sum + keys.reduce((inner, key) => inner + (counts[key] ?? 0), 0), 0)
}

const KNOWN_REASONS = new Set([
  'missing-target', 'required-cycle', 'path-duplicate', 'conflict', 'changed', 'broken-reference', 'hidden-blocks', 'no-route', 'not-checked', 'stopped',
  'own-account', 'parent-not-imported', 'attempts', 'check-failed', 'no-outcome', 'relink-not-run', 'exists-possibly-written-by-this-job', 'written-before-lost-outcome', 'invalid',
])
const FAILURE_CODES = new Set(['VALIDATION', 'FORBIDDEN', 'CONFLICT', 'NOT_FOUND', 'TRANSIENT', 'UNAUTHENTICATED'])

/** Whether an entry of the report needs the editor's attention: refused by the check, failed or skipped for a reason other than being unchanged. */
export function isTransferProblem(item: TransferReportItem): boolean {
  if (item.outcome === 'failed') return true
  if (item.outcome === 'skipped' && item.reason !== 'changed' && item.reason !== 'conflict') return true
  if (item.outcome === null && (item.check === 'invalid' || item.check === 'conflict')) return true
  return item.notes.length > 0 || (item.problems.broken?.length ?? 0) > 0
}

/** Whether the import replaces this stored entry with the content of the file under the given choice. */
export function isTransferReplacement(item: TransferReportItem, choice: { conflictMode: string, includeBroken: boolean, removeHiddenBlocks: boolean }): boolean {
  if (choice.conflictMode !== 'overwrite' || item.outcome !== null) return false
  if (item.check !== 'changed' && !(item.check === 'conflict' && item.reason !== 'path-duplicate')) return false
  if ((item.problems.broken?.length ?? 0) > 0 && !choice.includeBroken) return false
  return (item.problems.hiddenBlocks?.length ?? 0) === 0 || choice.removeHiddenBlocks
}

/** Why an entry was refused, skipped or failed, as a sentence in the admin language; never a code or a server text. */
export function transferEntryReason(item: TransferReportItem, t: Translate, areaLabel: string): string {
  if (item.failure !== null && (item.outcome === 'failed' || item.reason === 'check-failed' || item.reason === null)) {
    const code = FAILURE_CODES.has(item.failure.code) ? item.failure.code : 'OTHER'
    return t(`transfer.failure.${code}`, { area: areaLabel })
  }
  if (item.reason !== null) return t(`transfer.reason.${KNOWN_REASONS.has(item.reason) ? item.reason : 'other'}`, { area: areaLabel })
  if (item.check === 'conflict') return t('transfer.reason.conflict')
  if ((item.problems.broken?.length ?? 0) > 0) return t('transfer.reason.broken-reference')
  return t('transfer.reason.other')
}

/** Why a file was refused or an export stopped, as a sentence that names the area, never the member or the server text. */
export function transferRefusalText(refusal: TransferRefusal, t: Translate, areaOf: (area: string) => string): string {
  const area = refusal.member === undefined ? '' : areaOf(memberArea(refusal.member))
  const known = ['archive', 'format', 'format-version', 'invalid-entry', 'duplicate-id', 'checksum', 'limit', 'unsupported', 'forbidden', 'unauthenticated', 'read', 'expired']
  const reason = known.includes(refusal.reason) ? refusal.reason : 'other'
  return t(area === '' ? `transfer.refused.${reason}` : `transfer.refused.${reason}.area`, { area })
}

/** The bytes of a file in parts of at most `size` bytes. */
export function fileParts(total: number, size: number): { start: number, end: number }[] {
  const parts: { start: number, end: number }[] = []
  for (let start = 0; start < total; start += size) parts.push({ start, end: Math.min(total, start + size) })
  return parts
}
