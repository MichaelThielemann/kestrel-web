import type { CollectionTrashItem, Document } from '#kestrel-admin/types/api'
import { defineAction } from '#kestrel-core/app/utils/actions'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { restoreProblems } from '../utils/revision-restore'
import { isStaleConflict, withExpectedUpdatedAt } from '../utils/save-conflict'
import { defineUiStep } from './define'
import { inBlocks } from './mediaPrecheck'
import { dataReload } from './steps/route'
import type { ActionDeps, RefreshPort, WithDeps } from './types'

/** The most ids one purge request names. */
export const TRASH_BLOCK_SIZE = 200

/** Why an entry was not written back. `gone` is a translation whose entry no longer exists, or an entry that was removed meanwhile. */
export type TrashRefusal = 'path' | 'unique' | 'exists' | 'stale' | 'gone' | 'references' | 'other'

/** The outcome of restoring one row: the entry itself, then the translations that belonged to it. */
export interface TrashRestoreOutcome {
  id: string
  /** Whether the entry came back; false when the first write was refused. */
  restored: boolean
  /** The locales of the entry and of its translations that came back. */
  locales: string[]
  /** The translation entries that stayed in the trash because their write was refused, with the reason. */
  kept: { locale: string, refusal: TrashRefusal }[]
  refusal?: TrashRefusal
  /** The public path another entry holds, when the refusal is `path`. */
  path?: string
  /** What the answer says is wrong with the entry: invalid fields, references that do not exist any more. */
  lines: string[]
  /** The message of the answer for a refusal this module has no wording for. */
  message?: string
}

export interface TrashRestoreReport { outcomes: TrashRestoreOutcome[] }

export interface TrashRestoreInput extends WithDeps {
  collection: string
  items: readonly CollectionTrashItem[]
  refresh?: RefreshPort
  report?: (report: TrashRestoreReport) => void
}

export interface TrashPurgeReport {
  purged: number
  skipped: number
  /** The message of the first request that failed; null when none did. */
  failure: string | null
  cancelled: boolean
}

export interface TrashPurgeInput extends WithDeps {
  collection: string
  ids: readonly string[]
  refresh?: RefreshPort
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
  report?: (report: TrashPurgeReport) => void
}

export interface TrashEmptyInput extends WithDeps {
  collection: string
  refresh?: RefreshPort
  report?: (report: TrashPurgeReport) => void
}

interface PurgeAnswer { ids: string[], skipped?: unknown[] }

function refusalOf(e: unknown): { refusal: TrashRefusal, path?: string, lines: string[], message: string } {
  const err = toApiError(e)
  const lines = restoreProblems(err.details, {})
  if (err.status === 404) return { refusal: 'gone', lines, message: err.message }
  if (isStaleConflict(err)) return { refusal: 'stale', lines, message: err.message }
  const reason = err.details?.reason
  if (err.code === 'CONFLICT' && (reason === 'path' || reason === 'unique' || reason === 'exists')) {
    return { refusal: reason, ...(typeof err.details?.path === 'string' ? { path: err.details.path } : {}), lines, message: err.message }
  }
  if ((err.details?.refs?.length ?? 0) > 0) return { refusal: 'references', lines, message: err.message }
  return { refusal: 'other', lines, message: err.message }
}

async function restoreTranslation(deps: ActionDeps, collection: string, entry: string, expectedUpdatedAt: number): Promise<Document> {
  return deps.api<Document>(deps.capabilities.verbRoute(collection, 'restoreTranslationFromTrash', { entry }), { query: withExpectedUpdatedAt(undefined, expectedUpdatedAt) })
}

async function restoreRow(deps: ActionDeps, collection: string, item: CollectionTrashItem): Promise<TrashRestoreOutcome> {
  const outcome: TrashRestoreOutcome = { id: item.id, restored: false, locales: [], kept: [], lines: [] }
  const { capabilities } = deps
  let updatedAt: number
  try {
    if (item.kind === 'document') {
      const restored = await deps.api<Document>(capabilities.verbRoute(collection, 'restoreFromTrash', { entry: item.id }))
      updatedAt = restored.updatedAt
    } else {
      const stored = await deps.api<Document>(capabilities.verbRoute(collection, 'readAny', { id: item.documentId }), { query: item.locale === null ? undefined : { locale: item.locale } })
      updatedAt = (await restoreTranslation(deps, collection, item.id, stored.updatedAt)).updatedAt
    }
  } catch (e) {
    const { refusal, path, lines, message } = refusalOf(e)
    return { ...outcome, refusal, lines, message, ...(path === undefined ? {} : { path }) }
  }
  outcome.restored = true
  if (item.locale !== null) outcome.locales.push(item.locale)
  for (const sibling of item.translations) {
    if (sibling.locale === null) continue
    try {
      updatedAt = (await restoreTranslation(deps, collection, sibling.id, updatedAt)).updatedAt
      outcome.locales.push(sibling.locale)
    } catch (e) {
      outcome.kept.push({ locale: sibling.locale, refusal: refusalOf(e).refusal })
    }
  }
  return outcome
}

/** Writes trashed rows back one after the other, each through the same save steps as an import: a document under its old id, then its translations; a translation onto the stored document. A refused row is reported and does not stop the rest. */
export const restoreTrash = defineAction<TrashRestoreInput, TrashRestoreReport>({
  name: 'restoreTrash',
  steps: [
    defineUiStep<TrashRestoreInput, TrashRestoreReport>('trash.restore', async (ctx) => {
      const { deps, collection, items } = ctx.input
      const report: TrashRestoreReport = { outcomes: [] }
      ctx.result = report
      for (const item of items) report.outcomes.push(await restoreRow(deps, collection, item))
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
          report.failure = toApiError(e).message
          break
        }
        onProgress?.(index + 1, blocks.length)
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
        report.failure = toApiError(e).message
      }
      ctx.input.report?.(report)
    }),
    dataReload<TrashEmptyInput, TrashPurgeReport>(),
  ],
})
