import type { AdminRobotsPolicy, StaleStatus } from '#kestrel-admin/types/api'
import { readerFailure } from './reason-text'
import { counted, type WithheldRow } from './withheld-messages'
import type { IconName } from './icons'

type Translate = (key: string, params?: Record<string, unknown>) => string

/** The recorded outcome of one of delivery-static's index exports. */
export type ExportOutcome = NonNullable<StaleStatus['exports']['indexes']>

export interface ExportLine {
  id: keyof StaleStatus['exports']
  name: string
  tone: 'current' | 'warning' | 'failed' | 'skipped' | 'none'
  icon: IconName
  text: string
  error: string | null
  /** What follows from a failure, shown after the error. */
  hint: string | null
  /** Why the export failed and what to do, where the server names a reason the admin words. */
  cause?: string | null
  fix?: string
  /** The pages the text is about, as far as the account may see them, and how many more there are. */
  pages?: PageRows
}

/** Listed pages and how many more there are. */
export interface PageRows {
  rows: WithheldRow[]
  more: number
}

/** The line naming the policy robots.txt carries and where it comes from. */
export interface PolicyLine {
  name: string
  tone: 'warning' | 'none'
  icon: IconName
  text: string
  hint: string | null
}

/** Which index files the site writes, from the admin schema. */
export interface IndexFiles {
  sitemap: boolean
  robots: boolean
  llmsFull: boolean
  search: boolean
  data: boolean
}

/** How times and lists of file names read in the admin's language. */
export interface ExportFormat {
  time: (ms: number) => string
  list: (items: readonly string[]) => string
}

const FAILED_HINT_KEYS: Record<keyof StaleStatus['exports'], string> = {
  indexes: 'delivery.indexExportFailedHint',
  llmsFull: 'delivery.indexExportFailedHint',
  search: 'delivery.searchExportFailedHint',
  data: 'delivery.dataExportFailedHint',
}

function skippedText(t: Translate, at: string, kept: readonly string[], format: ExportFormat): string {
  return kept.length === 1
    ? t('delivery.exportSkippedOne', { at, file: kept[0] })
    : t('delivery.exportSkippedMany', { at, files: format.list(kept) })
}

function failureOf(t: Translate, outcome: ExportOutcome): { error: string | null; cause: string | null; fix?: string } {
  const { server, ...worded } = readerFailure(t, outcome.error, outcome.reason, 'delivery.export')
  return { ...worded, error: server }
}

function line(
  t: Translate,
  id: keyof StaleStatus['exports'],
  name: string,
  outcome: ExportOutcome | null,
  format: ExportFormat,
  skipped?: (at: string) => string,
): ExportLine {
  if (outcome === null)
    return { id, name, tone: 'none', icon: 'info', text: t('delivery.indexExportNone'), error: null, hint: null }
  const at = format.time(outcome.at)
  if (outcome.error !== null)
    return {
      id,
      name,
      tone: 'failed',
      icon: 'circle-x',
      text: t('delivery.indexExportFailed', { at }),
      ...failureOf(t, outcome),
      hint: t(FAILED_HINT_KEYS[id]),
    }
  if (outcome.skipped && skipped !== undefined)
    return { id, name, tone: 'skipped', icon: 'clock', text: skipped(at), error: null, hint: null }
  const key = outcome.entries === 1 ? 'delivery.indexExportWrittenOne' : 'delivery.indexExportWritten'
  return { id, name, tone: 'current', icon: 'check', text: t(key, { at, n: outcome.entries }), error: null, hint: null }
}

function withoutTextLine(t: Translate, written: ExportLine, count: number, rows: WithheldRow[]): ExportLine {
  return {
    ...written,
    tone: 'warning',
    icon: 'triangle-alert',
    text: `${written.text} ${counted(t, 'delivery.withoutText', count)}`,
    cause: t('delivery.withoutTextCause'),
    fix: t('delivery.withoutTextFix'),
    pages: { rows, more: rows.length === 0 ? 0 : Math.max(0, count - rows.length) },
  }
}

function llmsFullLine(
  t: Translate,
  outcome: StaleStatus['exports']['llmsFull'],
  format: ExportFormat,
  withoutText: WithheldRow[],
): ExportLine {
  const written = line(t, 'llmsFull', 'llms-full.txt', outcome, format, (at) =>
    skippedText(t, at, ['llms-full.txt'], format),
  )
  const count = outcome?.withoutText ?? 0
  return written.tone === 'current' && count > 0 ? withoutTextLine(t, written, count, withoutText) : written
}

/**
 * One line for the last export of the index files the site writes (sitemap.xml, robots.txt, llms.txt) and, while
 * `files.llmsFull`, `files.search` or `files.data` says the site writes them, one each for llms-full.txt, the search
 * index and the data files of all collections: when, how many entries, or why not. A skipped index export keeps
 * sitemap.xml and llms.txt and still writes robots.txt. `withoutText` holds the pages llms-full.txt lists without their text.
 */
export function exportLines(
  t: Translate,
  exports: StaleStatus['exports'],
  format: ExportFormat,
  files: IndexFiles,
  withoutText: WithheldRow[] = [],
): ExportLine[] {
  const kept = [...(files.sitemap ? ['sitemap.xml'] : []), 'llms.txt']
  const written = [...(files.sitemap ? ['sitemap.xml'] : []), ...(files.robots ? ['robots.txt'] : []), 'llms.txt']
  const indexes = line(t, 'indexes', format.list(written), exports.indexes, format, (at) => {
    const text = skippedText(t, at, kept, format)
    return files.robots ? `${text} ${t('delivery.indexExportRobotsWritten')}` : text
  })
  const llmsFull = files.llmsFull ? [llmsFullLine(t, exports.llmsFull, format, withoutText)] : []
  const search = files.search
    ? [
        line(t, 'search', t('delivery.searchIndexName'), exports.search, format, (at) =>
          t('delivery.searchExportSkipped', { at }),
        ),
      ]
    : []
  const data = files.data ? [line(t, 'data', t('delivery.dataFilesName'), exports.data, format)] : []
  return [indexes, ...llmsFull, ...search, ...data]
}

/** A message split at its backtick pairs: the pieces between them are code. */
export function codeSegments(text: string): { text: string; code: boolean }[] {
  return text
    .split('`')
    .map((part, index) => ({ text: part, code: index % 2 === 1 }))
    .filter((segment) => segment.text !== '')
}

/** A line's name split so the file names in it are code and the words joining them, such as "and", are not. */
export function fileNameSegments(text: string): { text: string; code: boolean }[] {
  return text
    .split(/(?<![\w.-])([\w-]+(?:\.[\w-]+)*\.(?:xml|txt))/)
    .map((part, index) => ({ text: part, code: index % 2 === 1 }))
    .filter((segment) => segment.text !== '')
}

const ROBOTS_SOURCE_KEYS: Record<AdminRobotsPolicy['source'], string> = {
  config: 'delivery.robotsSourceConfig',
  env: 'delivery.robotsSourceEnv',
  default: 'delivery.robotsSourceDefault',
}

/**
 * The line for the robots.txt policy: what it lets crawlers do and where the value comes from. A policy nobody set that
 * lets crawlers in carries a hint that a staging server should keep them out, as text, so the tone does not carry it alone.
 */
export function robotsPolicyLine(t: Translate, robots: AdminRobotsPolicy): PolicyLine {
  const effect = t(robots.policy === 'allow' ? 'delivery.robotsPolicyAllow' : 'delivery.robotsPolicyDisallow')
  const source = t(ROBOTS_SOURCE_KEYS[robots.source])
  const unguarded = robots.source === 'default' && robots.policy === 'allow'
  return {
    name: t('delivery.robotsPolicyName'),
    tone: unguarded ? 'warning' : 'none',
    icon: unguarded ? 'triangle-alert' : 'info',
    text: `${effect} ${source}`,
    hint: unguarded ? t('delivery.robotsPolicyHint') : null,
  }
}

/** Times with date and seconds, and lists joined by "and", in the admin's language `lang`. */
export function exportFormat(lang: string): ExportFormat {
  const time = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'medium' })
  const list = new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' })
  return { time: (ms) => time.format(new Date(ms)), list: (items) => list.format(items) }
}

function recordedSince(
  before: ExportOutcome | null | undefined,
  outcome: ExportOutcome | null,
): outcome is ExportOutcome {
  return outcome !== null && (before == null || outcome.at > before.at)
}

function failedOrSkipped(outcome: ExportOutcome): boolean {
  return outcome.error !== null || outcome.skipped
}

function newlyFailedOrSkipped(
  before: ExportOutcome | null | undefined,
  outcome: ExportOutcome | null,
  since: ExportOutcome | null | undefined,
  waiting: boolean,
): boolean {
  if (!recordedSince(before, outcome) || !failedOrSkipped(outcome)) return false
  if (waiting && !recordedSince(since, before ?? null)) return true
  return before == null || before.error !== outcome.error || before.skipped !== outcome.skipped
}

/**
 * What a polite live region says when an export the site writes recorded an outcome since `previous` that failed or
 * was skipped: each such row's name, text and cause, or the server's error where no cause is known. While a wait that began at `since` runs, the first outcome
 * recorded after `since` is always read out; otherwise, and for later outcomes in that wait, only one that failed or
 * was skipped where `previous` had not, or failed with another error. `null` on the first load (`previous` null) and
 * when nothing is to be read out.
 */
export function exportAnnouncement(
  t: Translate,
  previous: StaleStatus['exports'] | null,
  next: StaleStatus['exports'],
  format: ExportFormat,
  files: IndexFiles,
  since: StaleStatus['exports'] | null = null,
): string | null {
  if (previous === null) return null
  const said = exportLines(t, next, format, files)
    .filter((entry) => newlyFailedOrSkipped(previous[entry.id], next[entry.id], since?.[entry.id], since !== null))
    .map((entry) => {
      const named = entry.cause === t('reason.seeServerMessage') ? undefined : entry.cause
      const detail = named ?? entry.error
      return `${entry.name}: ${entry.text}${detail === null ? '' : ` ${detail}`}`
    })
  return said.length === 0 ? null : said.join(' ')
}

/** Whether each export in `ids` has recorded an outcome later than the one in `since`. */
export function exportsRecordedSince(
  since: StaleStatus['exports'] | null,
  next: StaleStatus['exports'],
  ids: readonly (keyof StaleStatus['exports'])[],
): boolean {
  return ids.every((id) => recordedSince(since?.[id], next[id]))
}

/** The one-word state of the index exports: a failure first, then a skipped export, then one that lacks a text, then that every file was written; none while one has no recorded export. */
export function exportStatusPill(
  t: Translate,
  lines: readonly ExportLine[],
): { variant: 'success' | 'warning' | 'danger'; text: string } | null {
  if (lines.some((entry) => entry.tone === 'failed')) return { variant: 'danger', text: t('delivery.statusFailed') }
  if (lines.some((entry) => entry.tone === 'skipped')) return { variant: 'warning', text: t('delivery.statusSkipped') }
  if (lines.some((entry) => entry.tone === 'warning'))
    return { variant: 'warning', text: t('delivery.statusIncomplete') }
  if (lines.length > 0 && lines.every((entry) => entry.tone === 'current'))
    return { variant: 'success', text: t('delivery.statusWritten') }
  return null
}
