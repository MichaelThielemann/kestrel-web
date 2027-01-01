import { isMarkupReason, reasonText, seesServerDetail } from './reason-text'
import type { Translate } from '../actions/types'
import { compactText, partsOf, stackTexts, type DisplayText, type FailureParts } from './display-text'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { failureParts, withDetail } from './api-failure'
import { isLanguageRefusal, languageRefusal } from './language-refusal'
import type {
  ApiFieldError,
  TransferConflictMode,
  TransferOverwriteCounts,
  TransferPhase,
  TransferRefusal,
  TransferReportItem,
} from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { gapPlaces, type GapSchema } from './gap-places'
import { humanizeFieldName } from './humanize'
import { lengthKindOf, tooLongText } from './length-limits'
import { isCorrectedNote } from './reported-corrections'
import { resolveLocalized } from './localized'
import { humanizeSchemaMessage } from './schema-messages'
import { unwordedEntries } from './unworded-entries'
import { validationParts } from './validation-text'

const RUNNING: readonly TransferPhase[] = ['staging', 'checking', 'importing', 'relinking', 'exporting', 'packing']

export const isTransferRunning = (phase: TransferPhase): boolean => RUNNING.includes(phase)

/** Whether a job in `phase` is an upload the server keeps open: it takes parts, or waits to be staged. */
export const isOpenUpload = (phase: TransferPhase): boolean => phase === 'uploading' || phase === 'uploaded'

/** The summary key of a content collection, as the module counts it. */
export const contentArea = (collection: string): string => `content.${collection}`

/** The area a member of the transfer file holds: `content/pages.jsonl` holds `content.pages`. */
export function memberArea(member: string): string {
  const content = /^content\/(.+)\.jsonl$/.exec(member)
  if (content?.[1] !== undefined) return contentArea(content[1])
  return member.replace(/\.jsonl$/, '')
}

/** What an area is called in the admin language: a collection by its plural label, the other areas by their own word. */
export function transferAreaLabel(
  area: string,
  collections: readonly Pick<AdminCollection, 'name' | 'label'>[],
  t: Translate,
  lang: string,
): string {
  if (area.startsWith('content.')) {
    const name = area.slice('content.'.length)
    const collection = collections.find((entry) => entry.name === name)
    return (
      resolveLocalized(collection?.label?.plural, lang) ??
      resolveLocalized(collection?.label?.singular, lang) ??
      humanizeFieldName(name)
    )
  }
  return t(`transfer.area.${area}`)
}

/** The areas of a summary in the order the page lists them: content first, then media, framing, media texts, users and account states. */
export function summaryAreas(summary: Record<string, unknown> | null): string[] {
  const order = ['media', 'framing', 'details', 'users', 'flag']
  const areas = Object.keys(summary ?? {})
  return [
    ...areas.filter((area) => area.startsWith('content.')).sort(),
    ...order.filter((area) => areas.includes(area)),
  ]
}

/** The sum of one status or outcome over every area of a summary. */
export function summaryTotal(summary: Record<string, Record<string, number>> | null, ...keys: string[]): number {
  return Object.values(summary ?? {}).reduce(
    (sum, counts) => sum + keys.reduce((inner, key) => inner + (counts[key] ?? 0), 0),
    0,
  )
}

const KNOWN_REASONS = new Set([
  'missing-target',
  'required-cycle',
  'path-duplicate',
  'conflict',
  'changed',
  'broken-reference',
  'hidden-blocks',
  'undeclared-content',
  'undeclared-in-file',
  'no-route',
  'not-checked',
  'stopped',
  'own-account',
  'not-a-reference',
  'media-file-missing',
  'parent-not-imported',
  'attempts',
  'check-failed',
  'no-outcome',
  'links-no-outcome',
  'relink-not-run',
  'exists-possibly-written-by-this-job',
  'written-before-lost-outcome',
  'invalid',
  'username',
  'unique',
  'exists',
  'location',
  'path',
  'same-file',
  'references-not-rewritten',
  'changed-since-check',
  'version-not-noted',
  'target-not-imported',
  'incomplete',
  'state-not-kept',
  'text-kept',
  'framing-kept',
])
const FAILURE_CODES = new Set(['VALIDATION', 'FORBIDDEN', 'CONFLICT', 'NOT_FOUND', 'TRANSIENT', 'UNAUTHENTICATED'])

/** Whether the lost run was the one that completes the links of a written entry. */
export const lostWhileLinking = (item: TransferReportItem): boolean =>
  item.reason === 'links-no-outcome' || item.failure?.reason === 'links-no-outcome'

/** Whether a run of the entry ended and recorded no result. */
export const lostItsRun = (item: TransferReportItem): boolean =>
  item.reason === 'no-outcome' || item.failure?.reason === 'no-outcome' || lostWhileLinking(item)

const concerns = (item: TransferReportItem, reason: 'incomplete' | 'broken-reference'): boolean =>
  item.outcome === null ||
  item.outcome === 'created' ||
  item.outcome === 'updated' ||
  (item.outcome === 'skipped' && item.reason === reason)

/** Whether empty required fields of the entry are still something to fill in. */
export const leavesGaps = (item: TransferReportItem): boolean =>
  item.notes.some((note) => note.reason === 'incomplete') ||
  (item.problems.incomplete !== undefined && concerns(item, 'incomplete'))

/** What the entry refers to that neither the file nor the site has, in its fields and in its body. */
export const brokenTargets = ({ problems }: Pick<TransferReportItem, 'problems'>) => [
  ...(problems.missing ?? []),
  ...(problems.broken ?? []),
]

/** The labels of the fields with such references, where the import writes them or left the entry out for them; empty for an entry that stays as it is. */
export function brokenPlaces(
  item: TransferReportItem,
  labelOf: (field: string) => string | undefined,
  choice?: ImportOptions,
): string[] {
  if (!concerns(item, 'broken-reference')) return []
  if (item.outcome === null && item.check === 'changed' && choice !== undefined && choice.conflictMode !== 'overwrite')
    return []
  return [...new Set(brokenTargets(item).map(({ field }) => fieldLabel(field, labelOf)))]
}

/** Whether an entry of the report needs the editor's attention: refused by the check, failed or skipped for a reason other than being unchanged. */
export function isTransferProblem(item: TransferReportItem): boolean {
  if (item.outcome === 'failed' || lostItsRun(item)) return true
  if (item.outcome === 'skipped' && item.reason !== 'changed' && item.reason !== 'conflict') return true
  if (item.outcome === null && (item.check === 'invalid' || item.check === 'conflict')) return true
  if (
    item.problems.undeclaredInFile !== undefined &&
    (item.outcome === null || item.outcome === 'created' || item.outcome === 'updated')
  )
    return true
  return (
    item.notes.some((note) => !isCorrectedNote(note)) ||
    leavesGaps(item) ||
    (brokenTargets(item).length > 0 && concerns(item, 'broken-reference'))
  )
}

/** The options of an overwrite import that decide which entries it replaces. */
export interface OverwriteOptions {
  includeBroken: boolean
  removeHiddenBlocks: boolean
  removeUndeclared: boolean
}

/** The key under which the per-choice counts of a job (`overwrite`, `incomplete`) hold these options. */
export function overwriteCountKey(options: OverwriteOptions): keyof TransferOverwriteCounts {
  if (options.includeBroken && options.removeHiddenBlocks) return 'both'
  if (options.includeBroken) return 'includeBroken'
  return options.removeHiddenBlocks ? 'removeHiddenBlocks' : 'neither'
}

/** The counts of a job that hold under these options: the ones of `undeclared` where the import may lose what the site does not declare. */
export function countsUnder<T extends { undeclared: unknown }>(
  job: T,
  options: ImportOptions,
): T | NonNullable<T['undeclared']> {
  return options.removeUndeclared && job.undeclared ? job.undeclared : job
}

/** Whether the check says an overwrite import with these options writes over the stored entry: `action` `replace` and every option of `requires` on. */
export function replacesUnder(item: TransferReportItem, options: OverwriteOptions): boolean {
  const plan = item.overwrite
  return plan !== null && plan.action === 'replace' && plan.requires.every((option) => options[option])
}

/** What a failed job shows: the refusal alone when the editor can act on it, else with the job id as the error id a support report names. */
export function transferFailureDisplay(
  refusal: TransferRefusal,
  { message, fix }: { message: string; fix?: string },
  jobId: string,
  t: Translate,
): DisplayText {
  const technical = isExpectedRefusal(refusal) ? [] : [{ text: t('error.idSegment', { id: jobId }), errorId: jobId }]
  return compactText({ message, technical, ...(fix === undefined ? {} : { fix }) })
}

/** The areas a staged file holds something of, with their number of entries, in the order of a summary. */
export function fileContents(
  counts: { content: Record<string, number>; media: number; framing: number; users: number } | null,
): { area: string; n: number }[] {
  if (counts === null) return []
  const content = Object.fromEntries(Object.entries(counts.content).map(([name, n]) => [contentArea(name), n]))
  const areas: Record<string, number> = {
    ...content,
    media: counts.media,
    framing: counts.framing,
    users: counts.users,
  }
  return summaryAreas(areas)
    .map((area) => ({ area, n: areas[area] ?? 0 }))
    .filter(({ n }) => n > 0)
}

/** What an import is confirmed with: the conflict mode and the options of an overwrite. */
export interface ImportOptions extends OverwriteOptions {
  conflictMode: TransferConflictMode
}

function planned(item: TransferReportItem, choice: ImportOptions | undefined): 'will' | 'ifReplaced' | null {
  const plan = item.overwrite
  if (plan === null || choice === undefined) return null
  const overwrite = choice.conflictMode === 'overwrite'
  if (plan.action === 'skip')
    return plan.reason !== 'incomplete' ? null : item.check === 'new' || overwrite ? 'will' : 'ifReplaced'
  if (!plan.requires.every((option) => choice[option])) return null
  if (plan.action === 'write') return 'will'
  if (plan.action !== 'replace') return null
  return overwrite ? 'will' : 'ifReplaced'
}

/** The line of an entry whose file leaves required fields of live content empty, naming the places; null when the report says nothing to add. `stateName` words a stored state value. */
export function incompleteLine(
  item: TransferReportItem,
  t: Translate,
  lang: string,
  schema: GapSchema,
  stateName: (value: string) => string,
  choice: ImportOptions | undefined,
): string | null {
  const found = item.problems.incomplete
  if (found === undefined) return null
  const places = gapPlaces(found.gaps, null, schema, lang, t, item.locale ?? undefined)
  const skips = found.action === 'skip'
  if (item.outcome === null) {
    const when = planned(item, choice)
    if (when === null) return null
    const skipped = skips || item.overwrite?.action === 'skip'
    if (when === 'will')
      return t(skipped ? 'transfer.entry.incompleteWillSkip' : 'transfer.entry.incompleteWillBeOffline', { places })
    return t(skipped ? 'transfer.entry.incompleteIfReplacedSkip' : 'transfer.entry.incompleteIfReplacedOffline', {
      places,
    })
  }
  if (item.outcome === 'skipped' && item.reason === 'incomplete')
    return t(item.check === 'new' ? 'transfer.entry.incompleteSkipped' : 'transfer.entry.incompleteSkippedKept', {
      places,
    })
  if (found.action !== 'offline' || (item.outcome !== 'created' && item.outcome !== 'updated')) return null
  const note = item.notes.find((entry) => entry.reason === 'incomplete')
  if (note?.value === undefined || note.written === undefined) return t('transfer.entry.incompleteOffline', { places })
  return t('transfer.entry.incompleteImported', {
    value: stateName(note.value),
    written: stateName(note.written),
    places,
  })
}

function fieldEntries(fields: unknown): ApiFieldError[] {
  if (!Array.isArray(fields)) return []
  return fields.flatMap((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) return []
    const field: unknown = Reflect.get(entry, 'field')
    const message: unknown = Reflect.get(entry, 'message')
    if (typeof field !== 'string' || typeof message !== 'string') return []
    const reason: unknown = Reflect.get(entry, 'reason')
    const locale: unknown = Reflect.get(entry, 'locale')
    const limit: unknown = Reflect.get(entry, 'limit')
    return [
      {
        field,
        message,
        ...(typeof limit === 'number' ? { limit } : {}),
        ...(typeof reason === 'string' ? { reason } : {}),
        ...(typeof locale === 'string' ? { locale } : {}),
      },
    ]
  })
}

function lengthRefusal(
  fields: unknown,
  t: Translate,
  labelOf: (field: string) => string | undefined,
): FailureParts | null {
  const entries = fieldEntries(fields)
  const long = entries.flatMap(({ field, limit }) =>
    limit === undefined ? [] : [tooLongText(t, lengthKindOf(field), limit)],
  )
  if (long.length === 0) return null
  const others = refusedFields(
    entries.filter(({ limit }) => limit === undefined),
    t,
    labelOf,
  )
  const causes = long.filter(({ message }, at) => long.findIndex((other) => other.message === message) === at)
  return partsOf(
    stackTexts([
      ...causes,
      ...(others.length === 0 ? [] : [t('transfer.failure.VALIDATION.fields', { fields: others.join('; ') })]),
    ]),
  )
}

function fieldLabel(field: string, labelOf: (field: string) => string | undefined): string {
  const [, locale, name = field] = /^locales\.([^.]+)\.([^.]+)/.exec(field) ?? []
  const label = labelOf(name) ?? humanizeFieldName(name)
  return locale === undefined ? label : `${label} (${locale.toUpperCase()})`
}

const isLostFile = ({ reason }: ApiFieldError) => reason === 'media-file-missing'

function refusedFields(fields: unknown, t: Translate, labelOf: (field: string) => string | undefined): string[] {
  return fieldEntries(fields).map((entry) =>
    isLostFile(entry)
      ? t('transfer.reason.media-file-missing')
      : `${fieldLabel(entry.field, labelOf)}: ${validationParts(t, humanizeSchemaMessage(t, undefined, entry.message)).cause}`,
  )
}

/** The field messages of an entry's failure the admin has no words for, as the server wrote them; empty without one. */
export function transferServerText(item: TransferReportItem): string {
  return unwordedEntries(
    fieldEntries(item.failure?.fields).filter((entry) => !isLanguageRefusal(entry.reason) && !isLostFile(entry)),
    [],
    '',
  ).join('; ')
}

/** The reason the check's plan gives for an entry that an import with this choice leaves out, where the entry names none of its own; its empty fields have a line of their own. */
export function plannedOut(item: TransferReportItem, choice: ImportOptions | undefined): string | null {
  const plan = item.overwrite
  if (item.outcome !== null || item.check === 'invalid' || plan === null || choice === undefined) return null
  const overwrite = choice.conflictMode === 'overwrite'
  if (item.check !== 'new' && !overwrite) return null
  if (plan.action === 'skip') return plan.reason === 'incomplete' ? null : plan.reason
  if (plan.action !== 'write' && plan.action !== 'replace') return null
  const off = plan.requires.filter((option) => !choice[option])
  const own = (option: (typeof off)[number]) => {
    if (option === 'removeUndeclared') return item.problems.undeclared?.total ?? item.problems.undeclaredInFile?.total
    return option === 'includeBroken' ? brokenTargets(item).length : item.problems.hiddenBlocks?.length
  }
  return off.length === 0 || off.some(own) ? null : 'parent-not-imported'
}

function entryReasonText(
  found: string,
  item: TransferReportItem,
  t: Translate,
  areaLabel: string,
  unknown: string,
): string {
  if (found === 'parent-not-imported' && item.area === 'content')
    return t(item.outcome === null ? 'transfer.parentNotImported.willSkip' : 'transfer.parentNotImported.skipped')
  const reason = found === 'differs' ? 'changed' : found
  return t(KNOWN_REASONS.has(reason) ? `transfer.reason.${reason}` : unknown, { area: areaLabel })
}

/** Why an entry was refused, skipped or failed, as a sentence in the admin language, with what to do where a language cannot go online; never a code or a server text. `labelOf` gives the label of a field of the entry's collection. */
export function transferEntryReason(
  item: TransferReportItem,
  t: Translate,
  areaLabel: string,
  labelOf: (field: string) => string | undefined = () => undefined,
  replacing = false,
  choice?: ImportOptions,
): string | FailureParts {
  if (lostItsRun(item)) {
    if (item.outcome === null) return t('transfer.reason.no-outcome.check')
    return t(lostWhileLinking(item) ? 'transfer.reason.links-no-outcome' : 'transfer.reason.no-outcome')
  }
  if (item.failure !== null && (item.outcome === 'failed' || item.reason === 'check-failed' || item.reason === null)) {
    const code = FAILURE_CODES.has(item.failure.code) ? item.failure.code : 'OTHER'
    const { reason, fields: refused } = item.failure
    if (reason === 'media-file-missing')
      return { message: t('transfer.reason.media-file-missing'), fix: t('transfer.reason.media-file-missing.fix') }
    if (reason === 'not-a-reference')
      return {
        message: t('transfer.reason.not-a-reference'),
        lines: fieldEntries(refused).map(({ field }) => fieldLabel(field, labelOf)),
      }
    const language =
      code === 'VALIDATION'
        ? languageRefusal(t, { fields: fieldEntries(refused), ...(reason === undefined ? {} : { reason }) })
        : undefined
    if (language !== undefined)
      return { message: withDetail(t, t('transfer.failure.VALIDATION'), language.message), fix: language.fix }
    if (code === 'VALIDATION' && reason !== undefined && isMarkupReason(reason)) {
      return {
        message: withDetail(t, t('transfer.failure.VALIDATION'), reasonText(t, { details: { reason } })?.message ?? ''),
        fix: t(`transfer.unreadFix.${reason}`),
      }
    }
    const long = code === 'VALIDATION' ? lengthRefusal(refused, t, labelOf) : null
    if (long !== null) return long
    const fields = code === 'VALIDATION' ? refusedFields(refused, t, labelOf) : []
    if (fields.length > 0) return t('transfer.failure.VALIDATION.fields', { fields: fields.join('; ') })
    const message = t(`transfer.failure.${code}`, { area: areaLabel })
    return code === 'TRANSIENT' ? { message, fix: t('transfer.failure.TRANSIENT.fix') } : message
  }
  const unknown =
    item.outcome === 'failed'
      ? 'transfer.reason.other'
      : replacing
        ? 'transfer.reason.replacing'
        : 'transfer.reason.unknownCheck'
  const matches = item.problems.matches?.length ?? 0
  if (matches > 1) return t('transfer.reason.matches', { n: matches })
  const plan = item.overwrite
  const stored =
    plan?.action === 'replace' || (plan?.action === 'skip' && plan.reason === 'incomplete' && item.check !== 'new')
  const kept =
    item.outcome === null && !replacing && choice !== undefined && choice.conflictMode !== 'overwrite' && stored
  const out = plannedOut(item, choice)
  if (out !== null) return entryReasonText(out, item, t, areaLabel, unknown)
  if (item.reason !== null && !(kept && item.reason === 'broken-reference'))
    return entryReasonText(item.reason, item, t, areaLabel, unknown)
  if (item.check === 'conflict') return t('transfer.reason.conflict')
  if (!kept && brokenTargets(item).length > 0) return t('transfer.reason.broken-reference')
  if (kept || item.check === 'changed') return t('transfer.reason.changed')
  return t(unknown)
}

const EXPECTED_REFUSALS = new Set([
  'archive',
  'format',
  'format-version',
  'invalid-entry',
  'duplicate-id',
  'checksum',
  'limit',
  'unsupported',
  'forbidden',
  'unauthenticated',
  'model',
  'plan',
  'not-a-reference',
  'file-missing',
  'kept-changing',
  'media-file-missing',
  'withheld-fields',
])

/** Whether a job stopped for a reason the editor can act on (what the file holds, its size, the account's rights), rather than because the server could not go on. */
export const isExpectedRefusal = (refusal: Pick<TransferRefusal, 'reason'>): boolean =>
  EXPECTED_REFUSALS.has(refusal.reason)

const JOB_REFUSALS: readonly string[] = [
  'archive',
  'format',
  'format-version',
  'invalid-entry',
  'duplicate-id',
  'checksum',
  'limit',
  'unsupported',
  'forbidden',
  'unauthenticated',
  'read',
  'expired',
  'model',
  'route',
  'plan',
  'attempts',
  'not-a-reference',
  'kept-changing',
  'media-file-missing',
  'withheld-fields',
]
const EXPORT_ONLY_REFUSALS = new Set([
  'forbidden',
  'unauthenticated',
  'read',
  'expired',
  'model',
  'route',
  'plan',
  'not-a-reference',
  'kept-changing',
  'media-file-missing',
  'withheld-fields',
])

/** Why a file was refused or an export stopped, as a sentence that names the area, never the member or the server text; a reason only an export gives reads as unknown on an import. */
export function transferRefusalText(
  refusal: Pick<TransferRefusal, 'reason' | 'member'>,
  t: Translate,
  areaOf: (area: string) => string,
  kind: 'import' | 'export',
): string {
  const area = refusal.member === undefined ? '' : areaOf(memberArea(refusal.member))
  const reason =
    JOB_REFUSALS.includes(refusal.reason) && !(kind === 'import' && EXPORT_ONLY_REFUSALS.has(refusal.reason))
      ? refusal.reason
      : 'other'
  return t(area === '' ? `transfer.refused.${reason}` : `transfer.refused.${reason}.area`, { area })
}

/** What to do about a stopped export, where its reason says so. */
export function exportRefusalFix(
  refusal: Pick<TransferRefusal, 'reason' | 'member'>,
  t: Translate,
  areaOf: (area: string) => string,
): string | undefined {
  if (seesServerDetail() && ['route', 'attempts'].includes(refusal.reason))
    return t(`transfer.refused.${refusal.reason}.adminFix`)
  if (
    [
      'limit',
      'expired',
      'model',
      'route',
      'plan',
      'attempts',
      'not-a-reference',
      'kept-changing',
      'media-file-missing',
      'withheld-fields',
    ].includes(refusal.reason)
  )
    return t(`transfer.refused.${refusal.reason}.fix`)
  if (refusal.reason !== 'forbidden') return undefined
  const area = refusal.member === undefined ? '' : areaOf(memberArea(refusal.member))
  return t(area === '' ? 'transfer.refused.forbidden.fix' : 'transfer.refused.forbidden.fix.area', { area })
}

/** The limits a refused transfer names that the admin words as such; `maxOpenUploads` reads as the reason `too-many-uploads`. */
export const TRANSFER_LIMIT_NAMES: ReadonlySet<string> = new Set([
  'maxArchiveBytes',
  'maxImportEntries',
  'maxParts',
  'maxEntryBytes',
  'maxJsonBytes',
  'maxEntries',
  'maxUncompressedBytes',
])

interface LimitedEntry {
  limit?: string | number
  member?: string
  line?: number
}

function limitMessage(t: Translate, { limit, member, line }: LimitedEntry, areaOf: (area: string) => string): string {
  if (limit !== 'maxEntryBytes' || member === undefined) return t(`transfer.limit.${limit}`)
  const area = areaOf(memberArea(member))
  return line === undefined
    ? t('transfer.limit.maxEntryBytes.area', { area })
    : t('transfer.limit.maxEntryBytes.line', { area, line })
}

function limitText(
  t: Translate,
  refusal: LimitedEntry,
  areaOf: (area: string) => string,
): { message: string; fix: string } | null {
  const { limit } = refusal
  if (typeof limit !== 'string' || !TRANSFER_LIMIT_NAMES.has(limit)) return null
  return {
    message: limitMessage(t, refusal, areaOf),
    fix: t(`transfer.limit.${limit}.${seesServerDetail() ? 'adminFix' : 'fix'}`),
  }
}

/** Whether the report of an export that ended for `reason` lists the entries it was refused for. */
export const listsRefusedEntries = (reason: string | undefined): boolean =>
  reason === 'invalid-entry' || reason === 'not-a-reference' || reason === 'media-file-missing'

/** Why a job ended and what to do, with the limit, the cause of a failed read and the last progress where the server names them. */
export function transferFailureText(
  refusal: Pick<TransferRefusal, 'reason' | 'member' | 'line' | 'limit' | 'cause' | 'progressAt'>,
  t: Translate,
  areaOf: (area: string) => string,
  kind: 'import' | 'export',
  formatTime: (ms: number) => string = String,
): { message: string; fix?: string } {
  const limit = refusal.reason === 'limit' ? limitText(t, refusal, areaOf) : null
  if (limit !== null) return limit
  if (kind === 'export' && refusal.reason === 'invalid-entry')
    return { message: t('transfer.export.unreadable'), fix: t('transfer.export.unreadable.fix') }
  if (refusal.reason === 'file-missing')
    return { message: t('transfer.refused.file-missing'), fix: t('transfer.refused.file-missing.fix') }
  const cause =
    refusal.cause === 'scope-timeout'
      ? { message: t('transfer.cause.scopeTimeout'), fix: t('transfer.cause.scopeTimeout.fix') }
      : refusal.cause === undefined
        ? null
        : reasonText(t, { step: 'transfer', details: { reason: refusal.cause } })
  const lastRead =
    refusal.reason === 'expired' && refusal.progressAt !== undefined
      ? t('transfer.refused.expired.lastRead', { time: formatTime(refusal.progressAt) })
      : undefined
  const message = [transferRefusalText(refusal, t, areaOf, kind), cause?.message, lastRead]
    .filter((part) => part !== undefined)
    .join(' ')
  const damaged = kind === 'import' && refusal.reason === 'checksum' ? t('transfer.refused.checksum.fix') : undefined
  const fix =
    cause?.fix ?? (kind === 'export' || refusal.reason === 'limit' ? exportRefusalFix(refusal, t, areaOf) : damaged)
  return { message, ...(fix === undefined ? {} : { fix }) }
}

/** What a transfer note says of an expired session, `null` for any other failure. */
export function signedOutParts(t: Translate, e: unknown): FailureParts | null {
  const failure = toApiError(e)
  if (failure.code !== 'UNAUTHENTICATED' || !failure.reached) return null
  return { message: t('error.sessionExpired'), fix: t('transfer.error.signedOut.fix') }
}

/** The cause and fix of a refused transfer request: a refusal of the file or of a job as `transferRefusalText` words it, any other as the reason catalog does. */
export function transferRequestText(
  reason: string,
  t: Translate,
  areaOf: (area: string) => string,
  kind: 'import' | 'export',
  details: { limit?: string | number; phase?: string; member?: string; line?: number } = {},
): { message: string; fix?: string } {
  if (reason === 'phase' && details.phase === 'cancelled')
    return { message: t('transfer.phase.cancelled'), fix: t(`transfer.phase.cancelled.fix.${kind}`) }
  if (reason === 'creator' && kind === 'export')
    return { message: t('transfer.export.foreign'), fix: t('transfer.export.foreign.fix') }
  const limit = reason === 'limit' ? limitText(t, details, areaOf) : null
  if (limit !== null) return limit
  const worded = JOB_REFUSALS.includes(reason) ? null : reasonText(t, { step: 'transfer', details: { reason } })
  if (worded !== null) return worded
  const fix = kind === 'export' || reason === 'limit' ? exportRefusalFix({ reason }, t, areaOf) : undefined
  return { message: transferRefusalText({ reason }, t, areaOf, kind), ...(fix === undefined ? {} : { fix }) }
}

/** A request kestrel refused with a known cause: `lead` says what failed, `said` why and what to do; a server failure also names its error id. */
export function transferFailedDisplay(
  t: Translate,
  e: unknown,
  lead: string,
  said: { message: string; fix?: string },
): DisplayText {
  const parts = failureParts(t, `${lead} ${said.message}`, toApiError(e), { idApart: true })
  return compactText(said.fix === undefined ? parts : { ...parts, fix: said.fix })
}
