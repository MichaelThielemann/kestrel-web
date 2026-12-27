import type { DisplayText } from '../utils/display-text'
import type { ApiPathConflict, CollectionTrashItem, Document } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { defineAction } from '#kestrel-core/app/utils/actions'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import type { ReplacedChoice, RestoreOmission } from '#kestrel-core/trash-restore'
import { apiErrorDisplay, failureDisplay, outcomeWords, withUnworded } from '../utils/api-failure'
import { BLOCKS_FIELD } from '../utils/block-fields'
import { mediaTypeText } from '../utils/media-type-text'
import { humanizeSchemaMessage, schemaMessageProblem } from '../utils/schema-messages'
import { documentRef, trashName, trashStatus } from '../utils/collection-trash'
import { noteGroups, undeclaredGroups, unofferedGroups } from '../utils/answered-gaps'
import { gapGroups, placeName, type GapDocument, type GapGroup } from '../utils/gap-places'
import { humanizeFieldName } from '../utils/humanize'
import type { RecordRef } from '../utils/referrer-label'
import { blockNamer, restoreProblems, type ProblemWording } from '../utils/revision-restore'
import { unwordedEntries } from '../utils/unworded-entries'
import { validationParts } from '../utils/validation-text'
import { withoutNullBranch } from '../utils/schema-problems'
import { seesServerDetail } from '../utils/reason-text'
import { checkedField, missingText } from '../utils/refusal-lines'
import { unreadText } from '../utils/unread-text'
import { replacedChoices } from '../utils/replaced-choices'
import { isStaleConflict, withExpectedUpdatedAt } from '../utils/save-conflict'
import { agreementQuery, omissionLines, type RestoreAgreement } from '../utils/trash-omissions'
import { defineUiStep } from './define'
import { localizedPathProblems } from './path-problems'
import { inBlocks } from '../utils/in-blocks'
import { placesOf, sayCorrections, type NamedAnswer } from './steps/corrected'
import { purgeBody, type BulkSkip } from './mediaTrash'
import { dataReload } from './steps/route'
import type { ActionDeps, RefreshPort, WithDeps } from './types'

/** The most ids one purge request names. */
export const TRASH_BLOCK_SIZE = 200

/** Why an entry was not written back. `gone` is a translation whose entry no longer exists, or an entry that was removed meanwhile; `omit` is one of which parts cannot come back, which the person has to agree to. */
export type TrashRefusal = 'path' | 'unique' | 'exists' | 'confirm' | 'omit' | 'stale' | 'gone' | 'references' | 'other'

/** Why an entry that was live is or comes back as a draft: its languages share address and status and the translations follow it, required fields are empty, the entry a translation belongs to is offline, or the caller may not publish. */
export type TrashDraftCause = 'translations' | 'fields' | 'hiddenFields' | 'entry' | 'permission'

/** What the answer of a refused restore says: which refusal it is, who holds the path or the value, and the words for it. */
export interface TrashRefused {
  refusal: TrashRefusal
  /** The public path another entry holds, when the refusal is `path`. */
  path?: string
  /** What the person calls the field whose value another entry has, when the refusal is `unique` and only this one can be meant. */
  field?: string
  /** The entry that has the path or the value, when the person may read its collection; for a path in the language of the path. */
  heldBy?: RecordRef
  /** What the answer says is wrong with the entry: invalid fields, references that do not exist any more. */
  lines: string[]
  /** Whether a line names a cause in the admin's words, so that no general sentence has to be said. */
  named?: boolean
  /** The message of the answer for a refusal this module has no wording for. */
  message: DisplayText
  /** What to do about a refused entry, where the answer's reason says so. */
  fix?: string
  /** The parts that cannot come back, when the refusal is `omit`. */
  omit?: readonly RestoreOmission[]
}

/** The outcome of restoring one row: the entry itself, then the translations that belonged to it. */
export interface TrashRestoreOutcome extends Partial<Omit<TrashRefused, 'lines'>>, Pick<TrashRefused, 'lines'> {
  id: string
  /** Whether the row was a deleted document or a removed translation. */
  kind: CollectionTrashItem['kind']
  /** Whether the entry came back; false when the first write was refused. */
  restored: boolean
  /** The locales of the entry and of its translations that came back. */
  locales: string[]
  /** The translation entries that stayed in the trash because their write was refused, with what the answer says. */
  kept: ({ id: string; locale: string } & TrashRefused)[]
  /** Whether the entry was live and came back in another state, as the server decides for a caller who may not publish it. */
  offline?: boolean
  /** Why it came back offline, or, with the refusal `confirm`, why the server will bring it back as a draft; absent there when the server names no other state. */
  draftCauses?: TrashDraftCause[]
  /** Whether the entry was live and came back live. */
  live?: boolean
  /** The required fields the answers, or the question of the refusal `confirm`, name as empty, one group per language with the answered document its pointers lead into. */
  gaps?: GapGroup[]
  /** The fields the answers name because they hold values their choices do not offer, one group per language like `gaps`. */
  unoffered?: GapGroup[]
  /** What came back although there is no field for it any more, one group per language like `gaps`. */
  undeclared?: GapGroup[]
  /** The choices that came back as another one, because the site no longer has what the entry held. */
  replaced?: ReplacedChoice[]
  /** The other languages of the entry that still lie in the trash once it came back. */
  languagesLeft?: readonly TrashedLanguage[]
  /** What the entry refers to and is gone; `inTrash` marks a file that lies in the trash. */
  missing?: readonly TrashMissing[]
}

/** A language of an entry in the trash, under the id of its row there. */
export interface TrashedLanguage {
  id: string
  locale: string
  expiresAt: number
}

/** A reference of a restored entry to something that is gone. */
export interface TrashMissing {
  field: string
  to: string
  id: string
  inTrash?: boolean
}

export interface TrashRestoreReport {
  outcomes: TrashRestoreOutcome[]
}

export interface TrashRestoreInput extends WithDeps {
  collection: string
  items: readonly CollectionTrashItem[]
  /** What the person agreed to, by the `id` of the item; without it the server refuses what needs a consent. */
  agreed?: ReadonlyMap<string, RestoreAgreement>
  /** The collection's fields, to name a refused field by its label. */
  fields?: Record<string, SerializedField>
  /** The block definitions, to name a refused block and its prop. */
  blockDefinitions?: readonly SerializedBlock[]
  /** The collection's workflow, to tell whether an entry that was live came back in another state. */
  workflow?: Workflow
  refresh?: RefreshPort
  report?: (report: TrashRestoreReport) => void
}

/** A row of the trash that is in use, with the number of entries the server counted. */
export interface UsedRow {
  id: string
  total: number
}

export interface TrashPurgeReport {
  /** The chosen rows that are gone; for the whole trash the entries, each language on its own. */
  purged: number
  skipped: number
  /** The rows that stayed because more entries use them than the request agreed to. */
  used: UsedRow[]
  /** The message of the first request that failed; null when none did. */
  failure: DisplayText | null
  cancelled: boolean
}

export interface TrashPurgeInput extends WithDeps {
  collection: string
  ids: readonly string[]
  /** How many entries may lose each document, by the id of its row; one that more use stays. */
  agreed?: ReadonlyMap<string, number>
  refresh?: RefreshPort
  signal?: AbortSignal
  /** Called after each block with the entries handled so far and the entries in all. */
  onProgress?: (done: number, total: number) => void
  report?: (report: TrashPurgeReport) => void
}

export interface TrashEmptyInput extends WithDeps {
  collection: string
  refresh?: RefreshPort
  report?: (report: TrashPurgeReport) => void
}

interface PurgeAnswer {
  ids: string[]
  skipped?: BulkSkip[]
}

interface Refused {
  collection: string
  fields: Record<string, SerializedField>
  definitions: readonly SerializedBlock[]
  item: Pick<CollectionTrashItem, 'kind' | 'fields'> & Partial<Pick<CollectionTrashItem, 'locale'>>
  parent?: string | null
  hasState?: boolean
  held?: GapDocument
}

interface ProblemLines {
  lines: string[]
  unsaid: boolean
  named: boolean
  raw: string[]
  fix?: string
  taken?: ApiPathConflict
}

function valueFixes(linkRefused: boolean, otherRefused: boolean): string[] {
  const admin = seesServerDetail()
  if (!linkRefused) return otherRefused ? [admin ? 'trash.refusal.rules.adminFix' : 'trash.refusal.rules.fix'] : []
  if (!otherRefused) return ['trash.refusal.link.fix']
  return ['trash.refusal.link.fix', admin ? 'trash.refusal.rules.othersAdminFix' : 'trash.refusal.rules.othersFix']
}

function problemLines(
  deps: ActionDeps,
  err: ReturnType<typeof toApiError>,
  { fields, definitions, item, parent = null, hasState = false }: Refused,
): ProblemLines {
  const { details } = err
  const { t } = deps
  const lang = deps.lang?.() ?? 'en'
  const labelOf = (name: string) => resolveLocalized(fields[name]?.label, lang)
  const refs = details?.refs ?? []
  const referring = new Set(refs.map((ref) => ref.field))
  const otherType = refs.some((ref) => ref.accept !== undefined && ref.contentType !== undefined)
  const labels = otherType ? [] : [...referring].map((name) => labelOf(name) ?? humanizeFieldName(name))
  const problems = localizedPathProblems(deps, details, { parent })
  const names = Object.fromEntries(
    Object.keys(fields).flatMap((key) => {
      const label = labelOf(key)
      return label === undefined ? [] : [[key, label]]
    }),
  )
  const blocksField = Object.keys(fields).find((key) => fields[key]?.type === 'blocks') ?? BLOCKS_FIELD
  const checked = checkedField(err.step)
  const unread = unreadText(t, details)
  let unsaid = false
  let linkRefused = false
  let otherRefused = false
  const wording: ProblemWording = {
    message: (text) => {
      const problem = schemaMessageProblem(text)
      if (problem === null) unsaid = true
      if (problem?.key === 'validation.linkAddress') linkRefused = true
      else otherRefused = true
      return validationParts(t, humanizeSchemaMessage(t, lang, text)).cause
    },
    missing: (target) => {
      otherRefused = true
      return missingText(t, target)
    },
    checked,
    redundant: (text) => schemaMessageProblem(text)?.key === 'validation.unexpected',
    blockName: blockNamer(item.fields[blocksField], definitions, lang, (n) =>
      t('revisions.restoreBlockUnnamed', { n }),
    ),
    block: (block, field, text) => t('revisions.restoreProblemBlock', { block, field, text }),
    position: (segments, field) =>
      placeName(`/${[field ?? [], segments].flat().join('/')}`, item.fields, { fields, blocks: definitions }, lang, t),
    mediaType: (accept, contentType) => {
      otherRefused = true
      return mediaTypeText(t, accept, contentType, 'trash.refusal.mediaType')
    },
    ...(unread === undefined ? {} : { unread }),
  }
  const worded = problems.texts.length > 0
  const rest = worded ? problems.rest : (details?.fields ?? [])
  const outside = rest.filter((entry) => !referring.has(entry.field))
  const others =
    details === undefined
      ? []
      : restoreProblems({ ...details, refs: otherType ? refs : [], fields: outside }, names, wording)
  const found = withoutNullBranch(details?.problems ?? [])
  const named =
    worded ||
    unread !== undefined ||
    refs.length > 0 ||
    [...outside, ...found].some((entry) => schemaMessageProblem(entry.message) !== null)
  const lines = [...problems.texts, ...others, ...labels]
  const conflicts = details?.conflicts ?? []
  const onlyTaken = lines.length > 0 && lines.length === conflicts.length
  const taken = onlyTaken && conflicts.length === 1 ? conflicts[0] : undefined
  const address =
    problems.fix ??
    (problems.languageFix !== undefined && item.kind === 'translation' && hasState
      ? t('trash.refusal.languageFix')
      : onlyTaken
        ? t('trash.refusal.path.fix')
        : undefined)
  const values = unsaid ? [] : valueFixes(linkRefused, otherRefused).map((key) => t(key))
  const fix =
    [address, ...values, unread && t(`trash.unreadFix.${unread.reason}`)].filter(Boolean).join(' ') || undefined
  return {
    lines,
    unsaid,
    named,
    raw: unwordedEntries(outside, found, err.message),
    ...(fix === undefined ? {} : { fix }),
    ...(taken === undefined ? {} : { taken }),
  }
}

function refusalMessage(deps: ActionDeps, e: unknown, { lines, unsaid, named, raw }: ProblemLines): DisplayText {
  const lead = deps.t('trash.refusal.other')
  if (lines.length === 0) return apiErrorDisplay(deps.t, e, lead, outcomeWords(deps.t, 'entryRestore'))
  if (!unsaid) return lead
  const err = toApiError(e)
  const said = failureDisplay(deps.t, withUnworded(deps.t, lead, err.message, raw), {
    ...err,
    outcome: outcomeWords(deps.t, 'entryRestore'),
  })
  return named || typeof said === 'string' ? said : { ...said, unworded: 'all' }
}

function takenField(deps: ActionDeps, named: string | undefined, { fields, item }: Refused): string | undefined {
  const unique = Object.keys(fields).filter((name) => fields[name]?.unique === true)
  const filled = unique.filter((name) => (item.fields[name] ?? null) !== null)
  const meant = named === undefined ? (filled.length > 0 ? filled : unique) : [named]
  const [name] = meant
  return meant.length !== 1 || name === undefined
    ? undefined
    : (resolveLocalized(fields[name]?.label, deps.lang?.() ?? 'en') ?? humanizeFieldName(name))
}

function heldBy(
  { capabilities }: ActionDeps,
  type: string,
  id: unknown,
  locale?: string | null,
): Pick<TrashRefused, 'heldBy'> {
  if (typeof id !== 'string' || !capabilities.hasVerb(type, 'readAny')) return {}
  return { heldBy: documentRef(type, id, locale) }
}

/** Reads the answer of a refused restore. */
export function refusalOf(deps: ActionDeps, e: unknown, refused: Refused): TrashRefused {
  const err = toApiError(e)
  const found = problemLines(deps, err, refused)
  const { lines, named, fix } = found
  const said = {
    lines,
    message: refusalMessage(deps, e, found),
    ...(named ? { named } : {}),
    ...(fix === undefined ? {} : { fix }),
  }
  if (err.status === 404) return { refusal: 'gone', ...said }
  if (isStaleConflict(err)) return { refusal: 'stale', ...said }
  const { collection, item, fields, definitions, held = item.fields } = refused
  if (found.taken !== undefined) {
    const { type, id, path, locale } = found.taken
    const answer: TrashRefused = { refusal: 'path', path, lines: [], message: said.message }
    return { ...answer, ...heldBy(deps, type, id, locale) }
  }
  const reason = err.details?.reason
  const omit = err.details?.omit ?? []
  if (err.code === 'CONFLICT' && omit.length > 0)
    return {
      refusal: 'omit',
      omit,
      message: said.message,
      lines: omissionLines(deps.t, deps.lang?.() ?? 'en', omit, held, { fields, blocks: definitions }),
    }
  if (err.code === 'CONFLICT' && reason === 'unique') {
    const field = takenField(deps, err.details?.field, refused)
    return {
      refusal: reason,
      ...(field === undefined ? {} : { field }),
      ...heldBy(deps, collection, err.details?.existingId),
      ...said,
    }
  }
  if (err.code === 'CONFLICT' && (reason === 'path' || reason === 'exists' || reason === 'confirm')) {
    return {
      refusal: reason,
      ...(typeof err.details?.path === 'string' ? { path: err.details.path } : {}),
      ...heldBy(deps, collection, err.details?.holderId, item.locale),
      ...said,
    }
  }
  const refs = err.details?.refs ?? []
  if (refs.length > 0 && !refs.some((ref) => ref.accept !== undefined && ref.contentType !== undefined))
    return { refusal: 'references', ...said }
  return { refusal: 'other', ...said }
}

async function restoreTranslation(
  deps: ActionDeps,
  collection: string,
  entry: string,
  expectedUpdatedAt: number,
  agreed: RestoreAgreement,
): Promise<Document> {
  return deps.api<Document>(deps.capabilities.verbRoute(collection, 'restoreTranslationFromTrash', { entry }), {
    query: withExpectedUpdatedAt(agreementQuery(agreed), expectedUpdatedAt),
  })
}

const hidesGap = (gaps: unknown): boolean => Array.isArray(gaps) && gaps.length === 0

const PARENT_REASONS = ['homeHasNoChildren', 'tooDeep']

async function parentTitleOf(
  deps: ActionDeps,
  collection: string,
  item: CollectionTrashItem,
  e: unknown,
  fields: Record<string, SerializedField>,
): Promise<string | null> {
  const id = item.fields.parent
  if (
    typeof id !== 'string' ||
    !(toApiError(e).details?.fields ?? []).some((field) => PARENT_REASONS.includes(field.reason ?? ''))
  )
    return null
  if (!deps.capabilities.hasVerb(collection, 'readAny')) return null
  try {
    const doc = await deps.api<Document>(deps.capabilities.verbRoute(collection, 'readAny', { id }))
    return trashName({ fields: doc }, '', fields) || null
  } catch {
    return null
  }
}

function questionOf(
  item: CollectionTrashItem,
  details: Record<string, unknown>,
): Pick<TrashRestoreOutcome, 'draftCauses' | 'gaps'> {
  const drafted = typeof details.written === 'string'
  const following = new Set(drafted ? item.translations.map((entry) => entry.locale) : [])
  const groups = gapGroups(details.gaps)
  const empty = groups.filter((group) => group.locale === undefined || !following.has(group.locale))
  const document = (group: GapGroup) =>
    group.locale === undefined || group.locale === item.locale ? { document: item.fields } : {}
  return {
    ...(drafted
      ? {
          draftCauses: [
            ...(empty.length > 0 ? ['fields' as const] : []),
            ...(hidesGap(details.gaps) ? ['hiddenFields' as const] : []),
            ...(empty.length < groups.length ? ['translations' as const] : []),
          ],
        }
      : {}),
    ...(empty.length > 0 ? { gaps: empty.map((group) => ({ ...group, ...document(group) })) } : {}),
  }
}

async function restoreRow(
  deps: ActionDeps,
  collection: string,
  item: CollectionTrashItem,
  agreed: RestoreAgreement,
  names: Pick<Refused, 'fields' | 'definitions'>,
  workflow: Workflow | undefined,
  answers: NamedAnswer[],
): Promise<TrashRestoreOutcome> {
  const outcome: TrashRestoreOutcome = {
    id: item.id,
    kind: item.kind,
    restored: false,
    locales: [],
    kept: [],
    lines: [],
  }
  const { capabilities } = deps
  let updatedAt: number
  let back: Document
  let entryState: unknown
  try {
    if (item.kind === 'document') {
      back = await deps.api<Document>(capabilities.verbRoute(collection, 'restoreFromTrash', { entry: item.id }), {
        query: agreementQuery(agreed),
      })
    } else {
      const stored = await deps.api<Document>(capabilities.verbRoute(collection, 'readAny', { id: item.documentId }), {
        query: item.locale === null ? undefined : { locale: item.locale },
      })
      entryState = workflow === undefined ? undefined : stored[workflow.field]
      back = await restoreTranslation(deps, collection, item.id, stored.updatedAt, agreed)
    }
    updatedAt = back.updatedAt
  } catch (e) {
    const said = refusalOf(deps, e, {
      ...names,
      collection,
      item,
      hasState: workflow !== undefined,
      parent: await parentTitleOf(deps, collection, item, e, names.fields),
    })
    return {
      ...outcome,
      ...said,
      ...(said.refusal === 'confirm' ? questionOf(item, { ...toApiError(e).details }) : {}),
    }
  }
  outcome.restored = true
  const gaps = new Map<string, GapGroup>()
  const unoffered = new Map<string, GapGroup>()
  const undeclared = new Map<string, GapGroup>()
  const replaced: ReplacedChoice[] = []
  const name = trashName(item, deps.t('common.untitled'), names.fields)
  const missing = new Map<string, TrashMissing>()
  let left: readonly TrashedLanguage[] | undefined
  let hidden = false
  let followed = false
  const note = (answer: Document, locale: string | null) => {
    const stillHidden = hidesGap(answer._incomplete?.gaps)
    followed = (hidden && !stillHidden) || followed
    hidden = stillHidden
    answers.push({ answer, name: locale === null ? name : `${name} (${locale.toUpperCase()})` })
    noteGroups(gaps, gapGroups(answer._incomplete?.gaps), answer, locale)
    noteGroups(unoffered, unofferedGroups(answer), answer, locale)
    noteGroups(undeclared, undeclaredGroups(answer), answer, locale)
    replaced.push(...replacedChoices(answer))
    left = answer._translationsInTrash
    for (const ref of answer._missingReferences?.references ?? []) missing.set(`${ref.field} ${ref.to} ${ref.id}`, ref)
  }
  note(back, item.locale)
  const state = workflow === undefined ? undefined : back[workflow.field]
  if (workflow !== undefined && typeof state === 'string' && trashStatus(item, workflow) === workflow.live)
    outcome[state === workflow.live ? 'live' : 'offline'] = true
  if (item.locale !== null) outcome.locales.push(item.locale)
  for (const sibling of item.translations) {
    if (sibling.locale === null) continue
    try {
      const answer = await restoreTranslation(
        deps,
        collection,
        sibling.id,
        updatedAt,
        agreed.confirmed ? { confirmed: true } : {},
      )
      updatedAt = answer.updatedAt
      followed = gaps.delete(sibling.locale) || followed
      unoffered.delete(sibling.locale)
      undeclared.delete(sibling.locale)
      note(answer, sibling.locale)
      outcome.locales.push(sibling.locale)
    } catch (e) {
      const translation = { kind: 'translation' as const, fields: item.fields, locale: sibling.locale }
      const parent = await parentTitleOf(deps, collection, item, e, names.fields)
      outcome.kept.push({
        id: sibling.id,
        locale: sibling.locale,
        ...refusalOf(deps, e, {
          ...names,
          collection,
          item: translation,
          held: null,
          hasState: workflow !== undefined,
          parent,
        }),
      })
    }
  }
  if (gaps.size > 0) outcome.gaps = [...gaps.values()]
  if (unoffered.size > 0) outcome.unoffered = [...unoffered.values()]
  if (undeclared.size > 0) outcome.undeclared = [...undeclared.values()]
  if (replaced.length > 0) outcome.replaced = replaced
  if (left !== undefined && left.length > 0) outcome.languagesLeft = left
  if (missing.size > 0) outcome.missing = [...missing.values()]
  if (outcome.offline) {
    const emptied: TrashDraftCause[] = [
      ...(gaps.size > 0 ? ['fields' as const] : []),
      ...(hidden ? ['hiddenFields' as const] : []),
      ...(followed ? ['translations' as const] : []),
    ]
    outcome.draftCauses =
      emptied.length > 0
        ? emptied
        : [typeof entryState === 'string' && entryState !== workflow?.live ? 'entry' : 'permission']
  }
  return outcome
}

/** Writes trashed rows back one after the other, each through the same save steps as an import: a document under its old id, then its translations; a translation onto the stored document. A refused row is reported and does not stop the rest. */
export const restoreTrash = defineAction<TrashRestoreInput, TrashRestoreReport>({
  name: 'restoreTrash',
  steps: [
    defineUiStep<TrashRestoreInput, TrashRestoreReport>('trash.restore', async (ctx) => {
      const { deps, collection, items, agreed, fields = {}, workflow } = ctx.input
      const report: TrashRestoreReport = { outcomes: [] }
      ctx.result = report
      const definitions = ctx.input.blockDefinitions ?? []
      const answers: NamedAnswer[] = []
      for (const item of items)
        report.outcomes.push(
          await restoreRow(
            deps,
            collection,
            item,
            agreed?.get(item.id) ?? {},
            { fields, definitions },
            workflow,
            answers,
          ),
        )
      sayCorrections(deps, answers, placesOf(deps, { fields, blocks: definitions }))
      ctx.input.report?.(report)
    }),
    dataReload<TrashRestoreInput, TrashRestoreReport>(),
  ],
})

function emptyPurge(): TrashPurgeReport {
  return { purged: 0, skipped: 0, used: [], failure: null, cancelled: false }
}

function take(report: TrashPurgeReport, answer: PurgeAnswer, chosen?: readonly string[]): void {
  const gone = new Set(answer.ids)
  report.purged += chosen === undefined ? gone.size : chosen.filter((id) => gone.has(id)).length
  report.skipped += answer.skipped?.length ?? 0
  report.used.push(
    ...(answer.skipped ?? [])
      .filter(({ reason }) => reason === 'referenced')
      .map(({ id, total }) => ({ id, total: total ?? 0 })),
  )
}

/** Deletes the chosen rows for good, in blocks of 200, except what more entries use than `agreed` says, with the translation entries and the version history that belong to them. */
export const purgeTrash = defineAction<TrashPurgeInput, TrashPurgeReport>({
  name: 'purgeTrash',
  steps: [
    defineUiStep<TrashPurgeInput, TrashPurgeReport>('trash.purge', async (ctx) => {
      const { deps, collection, ids, agreed, signal, onProgress } = ctx.input
      const report = emptyPurge()
      ctx.result = report
      const blocks = inBlocks(ids, TRASH_BLOCK_SIZE)
      for (const [index, block] of blocks.entries()) {
        if (signal?.aborted) {
          report.cancelled = true
          break
        }
        try {
          take(
            report,
            await deps.api<PurgeAnswer>(deps.capabilities.verbRoute(collection, 'purgeTrash'), {
              body: purgeBody(block, agreed),
            }),
            block,
          )
        } catch (e) {
          report.failure = apiErrorDisplay(deps.t, e, deps.t('trash.purgeFailed'), outcomeWords(deps.t, 'trashPurge'))
          break
        }
        onProgress?.(Math.min((index + 1) * TRASH_BLOCK_SIZE, ids.length), ids.length)
      }
      ctx.input.report?.(report)
    }),
    dataReload<TrashPurgeInput, TrashPurgeReport>(),
  ],
})

/** Deletes everything in the trash of the collection for good, except what other entries still use. */
export const emptyCollectionTrash = defineAction<TrashEmptyInput, TrashPurgeReport>({
  name: 'emptyCollectionTrash',
  steps: [
    defineUiStep<TrashEmptyInput, TrashPurgeReport>('trash.empty', async (ctx) => {
      const { deps, collection } = ctx.input
      const report = emptyPurge()
      ctx.result = report
      try {
        take(report, await deps.api<PurgeAnswer>(deps.capabilities.verbRoute(collection, 'emptyTrash'), { body: {} }))
      } catch (e) {
        report.failure = apiErrorDisplay(deps.t, e, deps.t('trash.purgeFailed'), outcomeWords(deps.t, 'trashPurge'))
      }
      ctx.input.report?.(report)
    }),
    dataReload<TrashEmptyInput, TrashPurgeReport>(),
  ],
})
