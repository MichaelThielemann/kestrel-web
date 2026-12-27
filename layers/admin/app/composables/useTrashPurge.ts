import type { Ref } from 'vue'
import type { CollectionTrashItem } from '#kestrel-admin/types/api'
import { runAction } from '#kestrel-core/app/utils/actions'
import {
  emptyCollectionTrash,
  purgeTrash,
  TRASH_BLOCK_SIZE,
  type TrashPurgeReport,
  type UsedRow,
} from '../actions/collectionTrash'
import { toastUnexpected } from '../actions/steps/notify'
import { trashLocales } from '../utils/collection-trash'
import { countMessage } from '../utils/count-message'
import type { DisplayText } from '../utils/display-text'
import { inBlocks } from '../utils/in-blocks'
import type { ReferrersRead } from '../utils/references'
import { dialogState, type TrashDialogState } from '../utils/trash-dialog'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'
import type { useTrashFollowUp } from '#kestrel-admin/composables/useTrashFollowUp'

type Uses = ReadonlyMap<string, ReferrersRead> | null

/** The state of the trash view that deleting for good works on. */
export interface TrashPurgeOptions {
  items: Ref<CollectionTrashItem[]>
  total: Ref<number>
  error: Ref<DisplayText | null>
  dialog: Ref<TrashDialogState | null>
  busy: Ref<boolean>
  canPurge: Ref<boolean>
  followUp: Pick<ReturnType<typeof useTrashFollowUp>, 'rowsOf' | 'usesOf' | 'tracksUse'>
  nameOf: (id: string) => string
  remember: (found?: CollectionTrashItem[]) => void
  load: () => Promise<void>
  onSettled: () => void
  /** Ends the dialog and says on the page why the rows could not be read. */
  unread: (error: unknown) => void
}

/**
 * Deleting rows of a collection's trash for good: what uses them is looked up and named before, a row more entries use
 * than the question named stays and is offered once more with the number the server counted, and only a number a question
 * showed is sent.
 */
export function useTrashPurge(collection: Ref<string>, opts: TrashPurgeOptions) {
  const { items, total, dialog, busy, followUp } = opts
  const deps = useActionDeps()
  const toasts = useToast()
  const { t } = useT()
  let pending: string[] = []
  let agreed: ReadonlyMap<string, number> = new Map()
  let controller: AbortController | null = null

  function useOf(item: CollectionTrashItem, uses: Uses, told: number): ReferrersRead | undefined {
    const read = item.kind === 'document' ? uses?.get(item.documentId) : undefined
    if (read === undefined && told === 0) return undefined
    return { refs: read?.refs ?? [], hidden: read?.hidden ?? 0, total: Math.max(read?.total ?? 0, told) }
  }

  function rowsFor(
    found: readonly CollectionTrashItem[],
    uses: Uses,
    known: readonly UsedRow[],
  ): TrashDialogState['rows'] {
    const told = new Map(known.map((row) => [row.id, row.total]))
    return found
      .map((item) => ({
        id: item.id,
        name: opts.nameOf(item.id),
        locales: trashLocales(item),
        use: useOf(item, uses, told.get(item.id) ?? 0),
      }))
      .sort((a, b) => Number((b.use?.total ?? 0) > 0) - Number((a.use?.total ?? 0) > 0))
  }

  async function lookUp(ids: readonly string[]) {
    const found = await followUp.rowsOf(ids, items.value)
    opts.remember(found)
    return { found, uses: followUp.tracksUse() ? await followUp.usesOf(found) : null }
  }

  const ask = (state: TrashDialogState) => {
    pending = state.rows.map(({ id }) => id)
    agreed = new Map(
      state.rows.flatMap(({ id, use }) => (use !== undefined && use.total > 0 ? [[id, use.total] as const] : [])),
    )
    dialog.value = state
  }

  async function vanished() {
    dialog.value = null
    await opts.load()
    opts.onSettled()
  }

  async function askPurge(ids: string[], known: readonly UsedRow[] = []) {
    if (!ids.length || !opts.canPurge.value) return
    opts.remember()
    const listed = items.value.filter((item) => ids.includes(item.id))
    const checking = followUp.tracksUse() || listed.length < ids.length
    const asking = dialogState('purge', { rows: rowsFor(listed, null, known), total: ids.length, checking })
    ask(asking)
    if (!checking) return
    const mine = dialog.value
    try {
      const { found, uses } = await lookUp(ids)
      if (dialog.value !== mine) return
      if (found.length === 0) return await vanished()
      const rows = rowsFor(found, uses, known)
      ask({
        ...asking,
        rows,
        checking: false,
        unverified: followUp.tracksUse() && uses === null && rows.some((row) => row.use === undefined),
      })
    } catch (e) {
      if (dialog.value === mine) opts.unread(e)
    }
  }

  function askEmpty() {
    if (total.value) dialog.value = dialogState('empty', { total: total.value })
  }

  function onProgress(done: number, all: number) {
    if (dialog.value)
      dialog.value = { ...dialog.value, progress: { done, total: all }, stoppable: all - done > TRASH_BLOCK_SIZE }
  }

  async function run(current: TrashDialogState) {
    busy.value = true
    const purging = current.mode === 'purge'
    controller = purging ? new AbortController() : null
    const entries = purging ? pending.length : current.total
    dialog.value = {
      ...current,
      progress: purging ? { done: 0, total: entries } : null,
      stoppable: purging && inBlocks(pending, TRASH_BLOCK_SIZE).length > 1,
    }
    const reported: { report?: TrashPurgeReport } = {}
    const report = (rep: TrashPurgeReport) => {
      reported.report = rep
    }
    const r = purging
      ? await runAction(purgeTrash, {
          deps,
          collection: collection.value,
          ids: pending,
          agreed,
          refresh: opts.load,
          signal: controller?.signal,
          onProgress,
          report,
        })
      : await runAction(emptyCollectionTrash, { deps, collection: collection.value, refresh: opts.load, report })
    controller = null
    toastUnexpected(deps, r)
    const outcome = (r.ok ? r.result : undefined) ?? reported.report
    if (outcome) await settle(purging ? outcome : { ...outcome, purged: goneOf(entries, outcome) }, entries)
    else busy.value = false
  }

  function goneOf(entries: number, report: TrashPurgeReport): number {
    return Math.max(0, entries - (opts.error.value === null ? total.value : report.skipped))
  }

  async function settle(report: TrashPurgeReport, entries: number) {
    const { purged, used, failure, cancelled } = report
    const partly = failure !== null || cancelled
    if (purged > 0 && !partly) toasts.success(countMessage(t, 'trash.purged', purged))
    if (!partly && used.length === 0) {
      busy.value = false
      dialog.value = null
      opts.onSettled()
      return
    }
    const remaining = Math.max(0, entries - purged - (report.skipped - used.length))
    const { found, uses } =
      used.length === 0
        ? { found: [], uses: null }
        : await lookUp(used.map(({ id }) => id)).catch(() => ({
            found: items.value.filter((item) => used.some(({ id }) => id === item.id)),
            uses: null,
          }))
    busy.value = false
    dialog.value = dialogState('outcome', {
      rows: rowsFor(found, uses, used),
      total: entries,
      outcome: { purged, remaining, failure, cancelled },
      used,
      offered: opts.canPurge.value && used.length > 0,
      finished: true,
    })
  }

  return { askPurge, askEmpty, run, stop: () => controller?.abort() }
}
