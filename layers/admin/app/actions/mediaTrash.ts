import { defineAction, type ActionContext, type ActionStep } from '#kestrel-core/app/utils/actions'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { mediaRunSent, notifyMediaStateRun } from '../composables/useMediaChanges'
import type { FailureTrace } from '../utils/api-failure'
import type { ApiRoute } from '../utils/capabilities'
import { defineUiStep } from './define'
import { inBlocks } from '../utils/in-blocks'
import { dataReload } from './steps/route'
import type { UiStepName } from './step-names'
import type { RefreshPort, WithDeps } from './types'

/** An id the server left alone, with its reason: `not_found`, `not_trashed`, `referenced`; the last with the number of entries that use it. */
export interface BulkSkip {
  id: string
  reason: string
  total?: number
}

/** An id, or a folder path, whose request failed: the message of the answer and where the request can be found again, for `failureText`. */
export interface BulkFailure extends FailureTrace {
  id: string
  /** The message of the answer; empty when the answer carried none. */
  message: string
  status: number
  code: string
  /** False when no answer came from kestrel or the host server. */
  reached: boolean
  /** Whether the server marks the request as worth sending again. */
  retryable?: boolean
}

export interface BulkRename {
  id: string
  from: string
  to: string
}

/** An id that is in its target state, but whose public copy could not be removed (trash) or written (restore); repeating the request finishes the copy. */
export interface BulkCopyFailure {
  id: string
  message: string
}

/** The id a failed empty-trash request is reported under; it names the whole trash, not an item. */
export const WHOLE_TRASH = ''

/** A folder whose trash request succeeded, with the ids it moved; `moved` is empty for a folder that held nothing to trash, which is then gone. */
export interface BulkFolder {
  path: string
  moved: string[]
}

/** The per-item outcome of a trash, restore, purge or empty run. */
export interface BulkReport {
  /** Ids in the target state afterwards, including those already there. */
  done: string[]
  /** The ids among `done` that were in the target state before the run. */
  unchanged: string[]
  skipped: BulkSkip[]
  failed: BulkFailure[]
  /** Restored items that came back under a new display name. */
  renamed: BulkRename[]
  /** Ids in `done` whose public copy is not in step with their state yet. */
  copyFailed: BulkCopyFailure[]
  /** The run stopped between two blocks because its signal aborted. */
  cancelled: boolean
  /** File ids and folder paths of the blocks never sent because the run stopped. */
  unsent: string[]
  folders: BulkFolder[]
}

/** What every trash action takes: blocks stop once `signal` aborts, `onProgress` hears the blocks sent and the total after each one, and `report` gets the outcome before the reload, so it arrives even when the reload fails. */
export interface BulkInput extends WithDeps {
  refresh?: RefreshPort
  signal?: AbortSignal
  onProgress?: (done: number, total: number) => void
  report?: (report: BulkReport) => void
}

export interface TrashItemsInput extends BulkInput {
  fileIds: readonly string[]
  folderPaths: readonly string[]
}

export interface TrashIdsInput extends BulkInput {
  ids: readonly string[]
}

interface BulkAnswer {
  ids: string[]
  unchanged?: string[]
  skipped?: BulkSkip[]
  renamed?: BulkRename[]
  failed?: (BulkCopyFailure & { reason?: string })[]
  copyFailed?: BulkCopyFailure[]
}

/** The failure of an id the server could not move: its store's message, in an answer that otherwise succeeded. */
export const MOVE_FAILED = 'MOVE_FAILED'

/** The failure of an id whose final delete the server began and did not finish. */
export const PURGE_UNFINISHED = 'PURGE_UNFINISHED'
/** The code of an id a purge did not try, because another delete was refused. */
export const PURGE_NOT_TRIED = 'PURGE_NOT_TRIED'
/** The code of an id a purge did not delete, where the answer does not say whether it was tried. */
export const PURGE_INCOMPLETE = 'PURGE_INCOMPLETE'

interface BulkCall {
  route: ApiRoute
  body?: Record<string, unknown>
  ids: readonly string[]
  folder?: string
}

export function emptyBulkReport(): BulkReport {
  return {
    done: [],
    unchanged: [],
    skipped: [],
    failed: [],
    renamed: [],
    copyFailed: [],
    cancelled: false,
    unsent: [],
    folders: [],
  }
}

/** What a `BulkFailure` says about the request that threw `e`. */
export function failureOf(e: unknown): Omit<BulkFailure, 'id'> {
  const err = toApiError(e)
  return {
    message: err.message,
    status: err.status,
    code: err.code,
    reached: err.reached,
    ...(err.write ? { write: true } : {}),
    ...(err.retryable ? { retryable: true } : {}),
    ...(err.requestId ? { requestId: err.requestId } : {}),
    ...(err.runId ? { runId: err.runId } : {}),
    ...(err.step ? { step: err.step } : {}),
    ...(err.details ? { details: err.details } : {}),
  }
}

/** The code of a failed id by the reason the server gives a delete it did not finish. */
export const PURGE_REASON_CODES: Readonly<Record<string, string>> = {
  'delete-failed': PURGE_UNFINISHED,
  'not-tried': PURGE_NOT_TRIED,
}

function purgeCode(reason: string | undefined): string {
  return reason === undefined ? PURGE_INCOMPLETE : (PURGE_REASON_CODES[reason] ?? PURGE_UNFINISHED)
}

function notTried(id: string, message: string): BulkFailure {
  return { id, message, status: 0, code: PURGE_NOT_TRIED, reached: true }
}

function reportRefused(report: BulkReport, ids: readonly string[], e: unknown): void {
  const failure = failureOf(e)
  const { failed, skipped } = toApiError(e).details ?? {}
  if (failed === undefined && skipped === undefined) {
    report.failed.push(...ids.map((id) => ({ id, ...failure })))
    return
  }
  notifyMediaStateRun((skipped ?? []).filter((s) => s.reason === 'not_found').map((s) => s.id))
  report.skipped.push(...(skipped ?? []))
  report.failed.push(
    ...(failed ?? []).map(({ id, message, reason }) =>
      reason === 'not-tried' ? notTried(id, message) : { id, ...failure },
    ),
  )
}

function bulkStep<I extends BulkInput>(
  name: UiStepName,
  calls: (ctx: ActionContext<I, BulkReport>) => BulkCall[],
): ActionStep<I, BulkReport> {
  return defineUiStep<I, BulkReport>(name, async (ctx) => {
    const { deps, signal, onProgress } = ctx.input
    const report = emptyBulkReport()
    ctx.result = report
    const list = calls(ctx)
    const unfinished = name === 'media.purge' || name === 'media.emptyTrash' ? PURGE_UNFINISHED : MOVE_FAILED
    const settle = list.map((call) => mediaRunSent(call.ids))
    for (const [index, call] of list.entries()) {
      if (signal?.aborted) {
        report.cancelled = true
        report.unsent.push(...list.slice(index).flatMap((c) => c.ids))
        break
      }
      try {
        const answer = await deps.api<BulkAnswer>(call.route, call.body ? { body: call.body } : undefined)
        const unchanged = answer.unchanged ?? []
        notifyMediaStateRun([
          ...answer.ids,
          ...(answer.skipped ?? []).filter((s) => s.reason === 'not_found').map((s) => s.id),
        ])
        report.done.push(...answer.ids)
        report.unchanged.push(...unchanged)
        report.skipped.push(...(answer.skipped ?? []))
        report.renamed.push(...(answer.renamed ?? []))
        report.copyFailed.push(...(answer.copyFailed ?? []))
        report.failed.push(
          ...(answer.failed ?? []).map(({ id, message, reason }) => ({
            id,
            message,
            status: 0,
            code: unfinished === MOVE_FAILED ? MOVE_FAILED : purgeCode(reason),
            reached: true,
          })),
        )
        if (call.folder !== undefined)
          report.folders.push({ path: call.folder, moved: answer.ids.filter((id) => !unchanged.includes(id)) })
      } catch (e) {
        reportRefused(report, call.ids, e)
      }
      settle[index]?.()
      onProgress?.(index + 1, list.length)
    }
    for (const release of settle) release()
    ctx.input.report?.(report)
  })
}

const reload = <I extends BulkInput>() => dataReload<I, BulkReport>()

/** Moves files, in blocks of 200 ids, and whole folders to the trash; a folder's failure is reported under its path. */
export const trashItems = defineAction<TrashItemsInput, BulkReport>({
  name: 'trashItems',
  steps: [
    bulkStep<TrashItemsInput>('media.trash', (ctx) => {
      const { capabilities } = ctx.input.deps
      return [
        ...inBlocks(ctx.input.fileIds).map((ids) => ({ route: capabilities.route('trashMedia'), body: { ids }, ids })),
        ...ctx.input.folderPaths.map((path) => ({
          route: capabilities.route('trashMediaFolder', { path }),
          ids: [path],
          folder: path,
        })),
      ]
    }),
    reload<TrashItemsInput>(),
  ],
})

/** Brings trashed items back, in blocks of 200 ids; a display name taken meanwhile is reported in `renamed`. */
export const restoreItems = defineAction<TrashIdsInput, BulkReport>({
  name: 'restoreItems',
  steps: [
    bulkStep<TrashIdsInput>('media.restore', (ctx) =>
      inBlocks(ctx.input.ids).map((ids) => ({
        route: ctx.input.deps.capabilities.route('restoreMedia'),
        body: { ids },
        ids,
      })),
    ),
    reload<TrashIdsInput>(),
  ],
})

export interface PurgeItemsInput extends TrashIdsInput {
  /** How many entries may lose each file; one used by more stays in the trash. */
  agreed?: ReadonlyMap<string, number>
}

/** The body of a purge of `ids`, with the number of entries that may lose each one `agreed` names. */
export function purgeBody(ids: readonly string[], agreed: PurgeItemsInput['agreed']): Record<string, unknown> {
  const numbers = Object.fromEntries(ids.flatMap((id) => (agreed?.has(id) === true ? [[id, agreed.get(id)]] : [])))
  return Object.keys(numbers).length === 0 ? { ids } : { ids, breakReferences: numbers }
}

/** Deletes trashed items for good, in blocks of 200 ids; an item that more entries use than `agreed` says stays in the trash as skipped `referenced`. */
export const purgeItems = defineAction<PurgeItemsInput, BulkReport>({
  name: 'purgeItems',
  steps: [
    bulkStep<PurgeItemsInput>('media.purge', (ctx) =>
      inBlocks(ctx.input.ids).map((ids) => ({
        route: ctx.input.deps.capabilities.route('purgeMedia'),
        body: purgeBody(ids, ctx.input.agreed),
        ids,
      })),
    ),
    reload<PurgeItemsInput>(),
  ],
})

/** Deletes everything in the trash for good, except the items still in use; a failure is reported under `WHOLE_TRASH`. */
export const emptyTrash = defineAction<BulkInput, BulkReport>({
  name: 'emptyTrash',
  steps: [
    bulkStep<BulkInput>('media.emptyTrash', (ctx) => [
      { route: ctx.input.deps.capabilities.route('emptyMediaTrash'), body: {}, ids: [WHOLE_TRASH] },
    ]),
    reload<BulkInput>(),
  ],
})
