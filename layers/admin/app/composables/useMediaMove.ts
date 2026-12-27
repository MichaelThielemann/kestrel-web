import { computed, shallowRef, type ComputedRef } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { moveItems } from '../actions/media-move'
import { isAccountRefusal, toastUnexpected } from '../actions/steps/notify'
import type { ActionDeps, BusyPort, EachItemResult, RefreshPort } from '../actions/types'
import { fileReason, folderReason } from '../utils/bulk-files'
import { bulkJobText, jobStateText, jobTitle, retryLabel } from '../utils/bulk-jobs'
import { doneText, type BulkVerb } from '../utils/bulk-outcome'
import { entryFailure, isTriable, stopsRun, type ResultRow, type WaitingRow } from '../utils/bulk-result'
import type { FailureParts } from '../utils/display-text'
import { fileInLibrary } from '../utils/library'
import { opItemKey, type OpItem } from '../utils/ops'
import { runAction } from '#kestrel-core/app/utils/actions'

/** A file or folder to move, with the name its result shows. */
export interface MovedItem {
  item: OpItem
  name: string
}

/** What a move from the browser did not get done, in the words of a job that did the same. */
export interface MoveOutcome {
  title: string
  /** How far the move got before a failure ended it. */
  state?: FailureParts
  rows: readonly ResultRow[]
  left: readonly WaitingRow[]
  /** The button that sends again what can go through, what ended the run and what was left. */
  retry?: string
  /** What screen readers hear. */
  spoken: string
}

const goesAgain = (item: EachItemResult<unknown>): boolean => isTriable(item) || stopsRun(item)

interface Run {
  drop: number
  moved: readonly MovedItem[]
  dest: string
  done: number
  failed: readonly EachItemResult<unknown>[]
  left: readonly string[]
}

export interface UseMediaMoveOptions {
  deps: ActionDeps
  ops: BusyPort
  refresh: RefreshPort
  /** Whether a file of the result leads into the library; not from a picker, which it would close. */
  links: boolean
}

/** Moves files and folders from the browser. A run that did not get everything done leaves an `outcome` to show, until it is closed or `retry` gets the rest done; those of several runs follow one another in the order of the drops, and what a later drop moved leaves the earlier ones. `move` and `retry` resolve with the `opItemKey` of everything they moved, also where a failure ended the run. */
export function useMediaMove({ deps, ops, refresh, links }: UseMediaMoveOptions): {
  move: (moved: readonly MovedItem[], dest: string) => Promise<string[]>
  retry: () => Promise<string[]>
  close: () => void
  outcome: ComputedRef<MoveOutcome | null>
} {
  const { t } = deps
  const unfinished = shallowRef<readonly Run[]>([])
  const movedBy = new Map<string, number>()
  let drops = 0

  function settle({ drop }: Run, after?: Run, moved: readonly string[] = []): void {
    for (const key of moved) movedBy.set(key, Math.max(drop, movedBy.get(key) ?? 0))
    const open = [...unfinished.value.filter((run) => run.drop !== drop), ...(after === undefined ? [] : [after])]
    const stays = (run: Run, key: string): boolean => (movedBy.get(key) ?? 0) <= run.drop
    unfinished.value = open
      .map((run) => ({
        ...run,
        failed: run.failed.filter((item) => stays(run, item.id)),
        left: run.left.filter((key) => stays(run, key)),
      }))
      .filter((run) => run.failed.length + run.left.length > 0)
      .sort((a, b) => a.drop - b.drop)
  }

  const verbOf = ({ moved, dest }: Run): BulkVerb =>
    moved.every(({ item }) => item.type === 'file')
      ? { kind: 'move', folder: dest }
      : { kind: 'step', label: t('media.move.into', { folder: dest === '' ? t('media.topLevel') : dest }) }

  function jobOf({ dest, done, failed, left }: Run): BulkJob {
    return {
      id: '',
      action: 'move',
      collection: 'media',
      body: { folder: dest },
      query: {},
      total: done + failed.length + left.length,
      done,
      failed: failed.length,
      open: left.length,
      retryable: failed.filter(goesAgain).length,
      state: left.length > 0 ? 'stopped' : 'finished',
    }
  }

  async function send(before: Run, keys: readonly string[]): Promise<string[]> {
    const items = before.moved.filter(({ item }) => keys.includes(opItemKey(item))).map(({ item }) => item)
    const result = await runAction(moveItems, { deps, items, dest: before.dest, ops, refresh })
    toastUnexpected(deps, result)
    const report = result.ok ? result.result : undefined
    if (report === undefined) return []
    const failed = [
      ...before.failed.filter((item) => !keys.includes(item.id)),
      ...report.results.filter((item) => !item.ok),
    ]
    const after = { ...before, done: before.done + report.succeeded, failed, left: report.left ?? [] }
    if (failed.length === 0 && unfinished.value.some(({ drop }) => drop === before.drop))
      deps.toast.success(doneText(t, verbOf(after), after.done))
    const moved = report.results.filter((item) => item.ok).map((item) => item.id)
    settle(
      before,
      failed.length === 0 || (after.done === 0 && failed.every(isAccountRefusal)) ? undefined : after,
      moved,
    )
    return moved
  }

  const outcome = computed((): MoveOutcome | null => {
    const now = unfinished.value[0]
    if (now === undefined) return null
    const job = jobOf(now)
    const verb = verbOf(now)
    const named = ({ item, name }: MovedItem, gone = false): WaitingRow => ({
      id: opItemKey(item),
      name,
      ...(item.type === 'folder' ? { icon: 'folder' } : links && !gone ? { to: fileInLibrary(item.id) } : {}),
    })
    const retry = retryLabel(t, job)
    return {
      title: jobTitle(t, job, verb),
      ...(now.left.length > 0 ? { state: jobStateText(t, job).text } : {}),
      rows: now.moved.flatMap((moved) => {
        const item = now.failed.find((entry) => entry.id === opItemKey(moved.item))
        if (item === undefined) return []
        const failure = entryFailure(
          item,
          moved.item.type === 'file' ? fileReason(t, item, verb) : folderReason(t, item),
        )
        return [{ ...failure, ...(stopsRun(item) ? { again: true } : {}), ...named(moved, failure.gone) }]
      }),
      left: now.moved.filter(({ item }) => now.left.includes(opItemKey(item))).map((moved) => named(moved)),
      ...(retry === undefined ? {} : { retry }),
      spoken: bulkJobText(t, job, verb).text.message,
    }
  })

  return {
    move: (moved, dest) =>
      send(
        { drop: ++drops, moved, dest, done: 0, failed: [], left: [] },
        moved.map(({ item }) => opItemKey(item)),
      ),
    async retry() {
      const run = unfinished.value[0]
      return run === undefined ? [] : send(run, [...run.failed.filter(goesAgain).map((item) => item.id), ...run.left])
    },
    close() {
      const run = unfinished.value[0]
      if (run !== undefined) settle(run)
    },
    outcome,
  }
}
