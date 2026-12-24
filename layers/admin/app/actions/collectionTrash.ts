import type { DisplayText } from '../utils/display-text'
import type { CollectionTrashItem, Document } from '#kestrel-admin/types/api'
import type { SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { defineAction } from '#kestrel-core/app/utils/actions'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '../utils/api-failure'
import { trashName, trashStatus } from '../utils/collection-trash'
import { gapGroups, type GapGroup } from '../utils/gap-places'
import { humanizeFieldName } from '../utils/humanize'
import { restoreProblems } from '../utils/revision-restore'
import { isStaleConflict, withExpectedUpdatedAt } from '../utils/save-conflict'
import { defineUiStep } from './define'
import { localizedPathProblems } from './path-problems'
import { inBlocks } from '../utils/in-blocks'
import { dataReload } from './steps/route'
import type { ActionDeps, RefreshPort, WithDeps } from './types'

/** The most ids one purge request names. */
export const TRASH_BLOCK_SIZE = 200

/** Why an entry was not written back. `gone` is a translation whose entry no longer exists, or an entry that was removed meanwhile. */
export type TrashRefusal = 'path' | 'unique' | 'exists' | 'confirm' | 'stale' | 'gone' | 'references' | 'other'

/** The outcome of restoring one row: the entry itself, then the translations that belonged to it. */
export interface TrashRestoreOutcome {
  id: string
  /** Whether the row was a deleted document or a removed translation. */
  kind: CollectionTrashItem['kind']
  /** Whether the entry came back; false when the first write was refused. */
  restored: boolean
  /** The locales of the entry and of its translations that came back. */
  locales: string[]
  /** The translation entries that stayed in the trash because their write was refused, with the reason. */
  kept: { locale: string, refusal: TrashRefusal }[]
  refusal?: TrashRefusal
  /** The public path another entry holds, when the refusal is `path`. */
  path?: string
  /** The entry that holds the path, when the person may read it. */
  holder?: { id: string, name: string }
  /** What the answer says is wrong with the entry: invalid fields, references that do not exist any more. */
  lines: string[]
  /** What to do about a refused entry, where the answer's reason says so. */
  fix?: string
  /** The message of the answer for a refusal this module has no wording for. */
  message?: DisplayText
  /** Whether the entry was live and came back in another state, as the server decides for a caller who may not publish it. */
  offline?: boolean
  /** Whether the entry was live and came back live. */
  live?: boolean
  /** The required fields the answers name as empty, one group per language with the answered document its pointers lead into. */
  gaps?: GapGroup[]
}

export interface TrashRestoreReport { outcomes: TrashRestoreOutcome[] }

export interface TrashRestoreInput extends WithDeps {
  collection: string
  items: readonly CollectionTrashItem[]
  /** Whether the person confirmed that entries which were live come back live; without it the server refuses them. */
  confirmed: boolean
  /** The collection's fields, to name a refused field by its label. */
  fields?: Record<string, SerializedField>
  /** The collection's workflow, to tell whether an entry that was live came back in another state. */
  workflow?: Workflow
  refresh?: RefreshPort
  report?: (report: TrashRestoreReport) => void
}

export interface TrashPurgeReport {
  purged: number
  skipped: number
  /** The message of the first request that failed; null when none did. */
  failure: DisplayText | null
  cancelled: boolean
}

export interface TrashPurgeInput extends WithDeps {
  collection: string
  ids: readonly string[]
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

interface PurgeAnswer { ids: string[], skipped?: unknown[] }

function problemLines(deps: ActionDeps, details: ReturnType<typeof toApiError>['details'], fields: Record<string, SerializedField>, parent: string | null): { lines: string[], worded: boolean, fix?: string } {
  const labels = [...new Set((details?.refs ?? []).map((ref) => resolveLocalized(fields[ref.field]?.label, deps.lang?.() ?? 'en') ?? humanizeFieldName(ref.field)))]
  const problems = localizedPathProblems(deps, details, { parent })
  const names = Object.fromEntries(Object.entries(fields).flatMap(([key, field]) => {
    const label = resolveLocalized(field.label, deps.lang?.() ?? 'en')
    return label === undefined ? [] : [[key, label]]
  }))
  const worded = problems.texts.length > 0
  const lines = [...problems.texts, ...restoreProblems(details === undefined ? undefined : { ...details, refs: [], fields: worded ? problems.rest : details.fields }, names), ...labels]
  return { lines, worded, ...(problems.fix === undefined ? {} : { fix: problems.fix }) }
}

function refusalOf(deps: ActionDeps, e: unknown, fields: Record<string, SerializedField>, parent: string | null = null): { refusal: TrashRefusal, path?: string, holderId?: string, lines: string[], message: DisplayText, fix?: string } {
  const err = toApiError(e)
  const { lines, worded, fix } = problemLines(deps, err.details, fields, parent)
  const message = worded ? deps.t('trash.refusal.other') : apiErrorDisplay(deps.t, e, deps.t('trash.refusal.other'))
  if (err.status === 404) return { refusal: 'gone', lines, message, ...(fix === undefined ? {} : { fix }) }
  if (isStaleConflict(err)) return { refusal: 'stale', lines, message, ...(fix === undefined ? {} : { fix }) }
  const reason = err.details?.reason
  if (err.code === 'CONFLICT' && (reason === 'path' || reason === 'unique' || reason === 'exists' || reason === 'confirm')) {
    return { refusal: reason, ...(typeof err.details?.path === 'string' ? { path: err.details.path } : {}), ...(typeof err.details?.holderId === 'string' ? { holderId: err.details.holderId } : {}), lines, message, ...(fix === undefined ? {} : { fix }) }
  }
  if ((err.details?.refs?.length ?? 0) > 0) return { refusal: 'references', lines, message, ...(fix === undefined ? {} : { fix }) }
  return { refusal: 'other', lines, message, ...(fix === undefined ? {} : { fix }) }
}

async function restoreTranslation(deps: ActionDeps, collection: string, entry: string, expectedUpdatedAt: number, confirmed: boolean): Promise<Document> {
  const query = withExpectedUpdatedAt(undefined, expectedUpdatedAt)
  return deps.api<Document>(deps.capabilities.verbRoute(collection, 'restoreTranslationFromTrash', { entry }), { query: confirmed ? { ...(query ?? {}), confirmed: true } : query })
}

async function holderOf(deps: ActionDeps, collection: string, id: string, fields: Record<string, SerializedField>): Promise<{ id: string, name: string } | undefined> {
  const { capabilities } = deps
  if (!capabilities.hasVerb(collection, 'readAny')) return undefined
  try {
    const doc = await deps.api<Document>(capabilities.verbRoute(collection, 'readAny', { id }))
    return { id, name: trashName({ fields: doc }, deps.t('common.untitled'), fields) }
  } catch {
    return undefined
  }
}

const PARENT_REASONS = ['homeHasNoChildren', 'tooDeep']

async function parentTitleOf(deps: ActionDeps, collection: string, item: CollectionTrashItem, e: unknown, fields: Record<string, SerializedField>): Promise<string | null> {
  const id = item.fields.parent
  if (typeof id !== 'string' || !(toApiError(e).details?.fields ?? []).some((field) => PARENT_REASONS.includes(field.reason ?? ''))) return null
  if (!deps.capabilities.hasVerb(collection, 'readAny')) return null
  try {
    const doc = await deps.api<Document>(deps.capabilities.verbRoute(collection, 'readAny', { id }))
    return trashName({ fields: doc }, '', fields) || null
  } catch {
    return null
  }
}

async function restoreRow(deps: ActionDeps, collection: string, item: CollectionTrashItem, confirmed: boolean, fields: Record<string, SerializedField>, workflow: Workflow | undefined): Promise<TrashRestoreOutcome> {
  const outcome: TrashRestoreOutcome = { id: item.id, kind: item.kind, restored: false, locales: [], kept: [], lines: [] }
  const { capabilities } = deps
  let updatedAt: number
  let back: Document
  try {
    if (item.kind === 'document') {
      back = await deps.api<Document>(capabilities.verbRoute(collection, 'restoreFromTrash', { entry: item.id }), confirmed ? { query: { confirmed: true } } : undefined)
    } else {
      const stored = await deps.api<Document>(capabilities.verbRoute(collection, 'readAny', { id: item.documentId }), { query: item.locale === null ? undefined : { locale: item.locale } })
      back = await restoreTranslation(deps, collection, item.id, stored.updatedAt, confirmed)
    }
    updatedAt = back.updatedAt
  } catch (e) {
    const { refusal, path, holderId, lines, message, fix } = refusalOf(deps, e, fields, await parentTitleOf(deps, collection, item, e, fields))
    const holder = holderId === undefined ? undefined : await holderOf(deps, collection, holderId, fields)
    return { ...outcome, refusal, lines, message, ...(fix === undefined ? {} : { fix }), ...(path === undefined ? {} : { path }), ...(holder === undefined ? {} : { holder }) }
  }
  outcome.restored = true
  const gaps = new Map<string, GapGroup>()
  const note = (answer: Document, locale: string | null) => {
    for (const group of gapGroups(answer._incomplete?.gaps)) {
      const held = group.locale === (locale ?? undefined) ? answer : gaps.get(group.locale ?? '')?.document ?? answer
      gaps.set(group.locale ?? '', { ...group, document: held })
    }
  }
  note(back, item.locale)
  const state = workflow === undefined ? undefined : back[workflow.field]
  if (workflow !== undefined && typeof state === 'string' && trashStatus(item, workflow) === workflow.live) outcome[state === workflow.live ? 'live' : 'offline'] = true
  if (item.locale !== null) outcome.locales.push(item.locale)
  for (const sibling of item.translations) {
    if (sibling.locale === null) continue
    try {
      const answer = await restoreTranslation(deps, collection, sibling.id, updatedAt, confirmed)
      updatedAt = answer.updatedAt
      note(answer, sibling.locale)
      outcome.locales.push(sibling.locale)
    } catch (e) {
      outcome.kept.push({ locale: sibling.locale, refusal: refusalOf(deps, e, fields).refusal })
    }
  }
  if (gaps.size > 0) outcome.gaps = [...gaps.values()]
  return outcome
}

/** Writes trashed rows back one after the other, each through the same save steps as an import: a document under its old id, then its translations; a translation onto the stored document. A refused row is reported and does not stop the rest. */
export const restoreTrash = defineAction<TrashRestoreInput, TrashRestoreReport>({
  name: 'restoreTrash',
  steps: [
    defineUiStep<TrashRestoreInput, TrashRestoreReport>('trash.restore', async (ctx) => {
      const { deps, collection, items, confirmed, fields = {}, workflow } = ctx.input
      const report: TrashRestoreReport = { outcomes: [] }
      ctx.result = report
      for (const item of items) report.outcomes.push(await restoreRow(deps, collection, item, confirmed, fields, workflow))
      ctx.input.report?.(report)
    }),
    dataReload<TrashRestoreInput, TrashRestoreReport>(),
  ],
})

function emptyPurge(): TrashPurgeReport {
  return { purged: 0, skipped: 0, failure: null, cancelled: false }
}

function take(report: TrashPurgeReport, answer: PurgeAnswer): void {
  report.purged += answer.ids.length
  report.skipped += answer.skipped?.length ?? 0
}

/** Deletes the chosen rows for good, in blocks of 200, with the translation entries and the version history that belong to them. */
export const purgeTrash = defineAction<TrashPurgeInput, TrashPurgeReport>({
  name: 'purgeTrash',
  steps: [
    defineUiStep<TrashPurgeInput, TrashPurgeReport>('trash.purge', async (ctx) => {
      const { deps, collection, ids, signal, onProgress } = ctx.input
      const report = emptyPurge()
      ctx.result = report
      const blocks = inBlocks(ids, TRASH_BLOCK_SIZE)
      for (const [index, block] of blocks.entries()) {
        if (signal?.aborted) {
          report.cancelled = true
          break
        }
        try {
          take(report, await deps.api<PurgeAnswer>(deps.capabilities.verbRoute(collection, 'purgeTrash'), { body: { ids: block } }))
        } catch (e) {
          report.failure = apiErrorDisplay(deps.t, e, deps.t('trash.purgeFailed'))
          break
        }
        onProgress?.(Math.min((index + 1) * TRASH_BLOCK_SIZE, ids.length), ids.length)
      }
      ctx.input.report?.(report)
    }),
    dataReload<TrashPurgeInput, TrashPurgeReport>(),
  ],
})

/** Deletes everything in the trash of the collection for good. */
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
        report.failure = apiErrorDisplay(deps.t, e, deps.t('trash.purgeFailed'))
      }
      ctx.input.report?.(report)
    }),
    dataReload<TrashEmptyInput, TrashPurgeReport>(),
  ],
})
