import type { DisplayText } from '../utils/display-text'
import { readPages } from '../utils/list-reader'
import { computed, onMounted, ref } from 'vue'
import type { MediaTrashItem, MediaTrashPage } from '#kestrel-admin/types/api'
import { DEFAULT_PER_PAGE, clampPerPage } from '#kestrel-admin/utils/kestrel'
import { runAction } from '#kestrel-core/app/utils/actions'
import { inBlocks } from '../utils/in-blocks'
import { lookUpMedia } from '../utils/media-lookup'
import { needsWarning, withUse } from '../actions/mediaPrecheck'
import { WHOLE_TRASH, emptyTrash, purgeItems, restoreItems, type BulkReport } from '../actions/mediaTrash'
import { toastUnexpected } from '../actions/steps/notify'
import type { ApiClient } from '../actions/types'
import type { CapabilityResolver } from '../utils/capabilities'
import { countMessage } from '../utils/count-message'
import { readUse } from '../utils/media-use'
import {
  countIsKnown,
  hasProblems,
  removalState,
  reportProblems,
  restoreMessages,
  toldUses,
  withTold,
  type RemovalDialogState,
  type RemovalEntry,
} from '../utils/media-removal'
import { apiErrorDisplay } from '../utils/api-failure'
import { askingAs } from '../utils/asking-as'
import { onMediaChanged } from './useMediaChanges'
import { useMediaJobs } from './useMediaJobs'
import { usePauseRetry } from './usePauseRetry'
import { pauseOf, type ServerPause } from '../utils/server-pause'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { useMediaPrecheck } from './useMediaPrecheck'
import { useMediaUndo } from './useMediaUndo'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useJobReload } from '#kestrel-admin/composables/useJobReload'
import { useListSelection } from '#kestrel-admin/composables/useListSelection'
import { useT } from '#kestrel-admin/composables/useT'
import { useToast } from '#kestrel-admin/composables/useToast'

/** The number of items in the media trash, for the library's entry to it; `null` while unknown or without access. */
export function useMediaTrashCount() {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const count = ref<number | null>(null)

  async function refresh() {
    if (!capabilities.has('listMediaTrash')) return
    try {
      count.value = (await api<MediaTrashPage>(capabilities.route('listMediaTrash'), { query: { limit: 1 } })).total
    } catch {
      count.value = null
    }
  }

  return { count, refresh, available: computed(() => capabilities.has('listMediaTrash')) }
}

const TRASH_SCANNED = 1000

/** What a search of the media trash found: the filename of each file by id, and whether it covered every item, so that a file not found is not in the trash. */
export interface TrashSearch {
  found: Map<string, string>
  whole: boolean
}

/** Looks the ids up in the media trash; reads at most the 1000 most recently trashed items. */
export async function searchTrash(
  api: ApiClient,
  capabilities: CapabilityResolver,
  ids: readonly string[],
): Promise<TrashSearch> {
  const found = new Map<string, string>()
  if (!ids.length || !capabilities.has('listMediaTrash')) return { found, whole: true }
  const wanted = new Set(ids)
  const read = await readPages<MediaTrashPage['items'][number]>(api, {
    route: capabilities.route('listMediaTrash'),
    maxLimit: capabilities.maxLimit('listMediaTrash'),
    query: {},
    most: TRASH_SCANNED,
    enough: (items) => items.filter((item) => wanted.has(item.id)).length === wanted.size,
  })
  if (read === null) return { found, whole: false }
  for (const item of read.rows) if (wanted.has(item.id)) found.set(item.id, item.filename)
  return { found, whole: !read.moved && read.rows.length >= read.total }
}

/** Where a file is: in the library or in the trash, with its name. */
export interface MediaLocation {
  name: string
  trashed: boolean
}

/**
 * Looks each of `ids` up in the library, then in the 1000 most recently trashed items; `null` for a file in neither, no
 * entry for one that may lie among the older items of a longer trash. An account that may not list one of the two finds
 * nothing there.
 */
export async function locateMedia(
  api: ApiClient,
  capabilities: CapabilityResolver,
  ids: readonly string[],
): Promise<Map<string, MediaLocation | null>> {
  const places = new Map<string, MediaLocation | null>()
  if (capabilities.has('listMedia'))
    for (const item of await lookUpMedia(api, capabilities.route('listMedia'), ids))
      places.set(item.id, { name: item.filename, trashed: false })
  const elsewhere = ids.filter((id) => !places.has(id))
  const { found, whole } = await searchTrash(api, capabilities, elsewhere)
  for (const id of elsewhere) {
    const name = found.get(id)
    if (name !== undefined) places.set(id, { name, trashed: true })
    else if (whole) places.set(id, null)
  }
  return places
}

/** The ids among `ids` that pages still use, looked up in blocks; empty without the lookup or when it fails, `pause` set when the server is not ready to say. */
export async function referencedIds(
  api: ApiClient,
  capabilities: CapabilityResolver,
  ids: readonly string[],
): Promise<{ used: Set<string>; pause: ServerPause | null }> {
  const used = new Set<string>()
  if (!ids.length || !capabilities.has('mediaReferrersMany')) return { used, pause: null }
  try {
    for (const [id, count] of await readUse(api, capabilities.route('mediaReferrersMany'), ids))
      if (count > 0) used.add(id)
  } catch (e) {
    used.clear()
    return { used, pause: pauseOf(toApiError(e)) }
  }
  return { used, pause: null }
}

/** The media trash view: one page of trashed items, which of them pages still use, a selection of them, restoring at once and deleting for good after a dialog. Stop is offered only while another request is left to send. A kept item off the page shown is named by a lookup in the trash. `onSettled` runs once a restore or a final delete is over and its dialog closed, and after a change made elsewhere reloaded the view, so the view can put focus back. */
export function useMediaTrash(opts: { onSettled?: () => void } = {}) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const deps = useActionDeps()
  const toasts = useToast()
  const undo = useMediaUndo({ inline: false })
  const jobs = useMediaJobs()
  const { tracksUse, precheck } = useMediaPrecheck(() => deps)
  const { t } = useT()
  const { primary } = useContentLocales()

  const items = ref<MediaTrashItem[]>([])
  const total = ref(0)
  const page = ref(1)
  const maxLimit = computed(() => capabilities.maxLimit('listMediaTrash'))
  const chosenPerPage = ref(DEFAULT_PER_PAGE)
  const perPage = computed(() => clampPerPage(chosenPerPage.value, maxLimit.value))
  const loading = ref(false)
  const busy = ref(false)
  const error = ref<DisplayText | null>(null)
  const dialog = ref<RemovalDialogState | null>(null)
  const inUse = ref<ReadonlySet<string>>(new Set())
  const lookupPause = ref<ServerPause | null>(null)
  const refusedPause = ref<ServerPause | null>(null)
  const usagePause = computed(() => lookupPause.value ?? refusedPause.value)
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / perPage.value)))
  const selection = useListSelection(computed(() => items.value))
  let pending: string[] = []
  let agreed: ReadonlyMap<string, number> = new Map()
  let controller: AbortController | null = null
  let token = 0
  let asked = 0

  const canRestore = computed(() => capabilities.has('restoreMedia'))
  const canPurge = computed(() => capabilities.has('purgeMedia'))
  const canEmpty = computed(() => capabilities.has('emptyMediaTrash'))
  let names = new Map<string, string>()
  const knownName = (id: string) => names.get(id) ?? items.value.find((item) => item.id === id)?.filename
  const nameOf = (id: string) => (id === WHOLE_TRASH ? t('media.trash.title') : (knownName(id) ?? id))

  async function markUsed(ids: readonly string[], my: number, background?: boolean) {
    const found = await referencedIds(askingAs(api, background), capabilities, ids)
    if (my !== token) return
    inUse.value = found.used
    lookupPause.value = found.pause
  }

  function askUseAgain(background?: boolean) {
    refusedPause.value = null
    return markUsed(
      items.value.map((item) => item.id),
      token,
      background,
    )
  }

  async function load() {
    const my = ++token
    loading.value = true
    try {
      const res = await api<MediaTrashPage>(capabilities.route('listMediaTrash'), {
        query: { limit: perPage.value, offset: (page.value - 1) * perPage.value, locale: primary.value },
      })
      if (my !== token) return
      error.value = null
      refusedPause.value = null
      items.value = res.items
      total.value = res.total
      void markUsed(
        res.items.map((item) => item.id),
        my,
      )
      const listed = new Set(res.items.map((item) => item.id))
      for (const id of [...selection.selected]) if (!listed.has(id)) selection.selected.delete(id)
      if (!res.items.length && page.value > 1) {
        page.value = Math.min(page.value - 1, totalPages.value)
        await load()
      }
    } catch (e) {
      if (my === token) error.value = apiErrorDisplay(t, e, t('media.trash.loadError'))
    } finally {
      if (my === token) loading.value = false
    }
  }

  function setPage(p: number) {
    page.value = p
    void load()
  }
  function setPerPage(n: number) {
    chosenPerPage.value = n
    page.value = 1
    void load()
  }

  async function restore(ids: string[], leftOut = 0) {
    if (!ids.length || busy.value) return
    busy.value = true
    const names = new Map(items.value.map((item) => [item.id, item.filename]))
    const reported: { report?: BulkReport } = {}
    const r = await runAction(restoreItems, {
      deps,
      ids,
      refresh: load,
      report: (report) => {
        reported.report = report
      },
    }).finally(() => {
      busy.value = false
    })
    toastUnexpected(deps, r)
    const report = (r.ok ? r.result : undefined) ?? reported.report
    if (!report) return
    undo.say(
      restoreMessages(t, report, (id) => names.get(id) ?? id, leftOut),
      undefined,
      names,
    )
    opts.onSettled?.()
  }

  async function askPurge(ids: string[], told: ReadonlyMap<string, number> = new Map()) {
    if (!ids.length || !canPurge.value || usagePause.value) return
    const my = ++asked
    pending = ids
    jobs.failure.value = null
    names = new Map([...names, ...items.value.map((item) => [item.id, item.filename] as const)])
    const entries = ids.map((id): RemovalEntry => {
      const item = items.value.find((i) => i.id === id)
      return withTold<RemovalEntry>(
        { id, name: nameOf(id), path: null, contentType: item?.contentType, refs: [] },
        told.get(id),
      )
    })
    agreed = agreeing(entries)
    dialog.value = removalState('purge', { files: ids.length, entries, checking: tracksUse() })
    if (!tracksUse()) return
    await checkPurge(ids, entries, my)
  }

  async function recheck(background?: boolean) {
    const current = dialog.value
    if (current?.mode !== 'purge' || !current.pause || busy.value) return
    await checkPurge(
      current.entries.map((entry) => entry.id),
      current.entries,
      asked,
      background,
    )
  }

  const agreeing = (entries: readonly RemovalEntry[]) =>
    new Map(entries.flatMap(({ id, uses }) => (uses === undefined ? [] : [[id, uses] as const])))

  async function checkPurge(ids: string[], entries: readonly RemovalEntry[], my: number, background?: boolean) {
    const report = await precheck({ fileIds: ids }, background)
    if (my !== asked || dialog.value?.mode !== 'purge') return
    const checked = entries.map((entry) =>
      withTold({ ...entry, refs: report.references.get(entry.id) ?? [], ...withUse(report, entry.id) }, entry.uses),
    )
    const taken = checked.filter((entry) => !entry.refused)
    pending = taken.map((entry) => entry.id)
    agreed = agreeing(taken)
    const known = report.checked || report.unchecked > 0
    dialog.value = {
      ...dialog.value,
      entries: checked,
      checking: false,
      ...(known ? { deletable: taken.length, deletableFolders: 0 } : {}),
      unverified: needsWarning(report) && !report.checked && checked.some((entry) => entry.uses === undefined),
      unchecked: report.unchecked,
      checkFailure: report.failure,
      pause: report.pause,
    }
  }

  function again(ids: string[]) {
    const told = toldUses(dialog.value?.skipped ?? [])
    refusedPause.value = null
    lookupPause.value = null
    void askPurge(ids, told)
  }

  function askEmpty() {
    if (!canEmpty.value || !total.value || usagePause.value) return
    pending = []
    names = new Map(items.value.map((item) => [item.id, item.filename]))
    dialog.value = removalState('empty', { files: total.value })
  }

  function onProgress(done: number, all: number) {
    if (dialog.value && all > 1)
      dialog.value = { ...dialog.value, progress: { done, total: all }, stoppable: done < all - 1 }
  }

  async function confirm() {
    const current = dialog.value
    if (!current || current.finished || current.checking || current.pause || busy.value) return
    busy.value = true
    const purging = current.mode !== 'empty'
    const started = purging
      ? jobs.purge(pending.map((id) => ({ id, filename: nameOf(id), breakReferences: agreed.get(id) })))
      : null
    if (started !== null) {
      await leave(started)
      return
    }
    controller = purging ? new AbortController() : null
    dialog.value = { ...current, stoppable: purging && inBlocks(pending).length > 1 }
    const reported: { report?: BulkReport } = {}
    const report = (rep: BulkReport) => {
      reported.report = rep
    }
    const r =
      current.mode === 'empty'
        ? await runAction(emptyTrash, { deps, refresh: load, report })
        : await runAction(purgeItems, {
            deps,
            ids: pending,
            agreed,
            refresh: load,
            signal: controller?.signal,
            onProgress,
            report,
          })
    controller = null
    toastUnexpected(deps, r)
    const outcome = (r.ok ? r.result : undefined) ?? reported.report
    if (outcome?.skipped.length) await nameKept(outcome)
    busy.value = false
    if (outcome) settle(outcome)
  }

  async function leave(started: Promise<boolean>) {
    const running = await started.finally(() => {
      busy.value = false
    })
    if (!running) return
    dialog.value = null
    selection.clear()
    opts.onSettled?.()
  }

  async function nameKept(report: BulkReport) {
    const unknown = report.skipped.map((s) => s.id).filter((id) => id !== WHOLE_TRASH && knownName(id) === undefined)
    try {
      for (const [id, filename] of (await searchTrash(api, capabilities, unknown)).found) names.set(id, filename)
    } catch {
      return
    }
  }

  function settle(report: BulkReport) {
    if (report.done.length) toasts.success(countMessage(t, 'media.trash.purged', report.done.length))
    const found = reportProblems(t, report, nameOf)
    const problems = canPurge.value ? found : { ...found, skipped: found.skipped.map(({ asks: _asks, ...row }) => row) }
    refusedPause.value = report.failed.map(pauseOf).find((pause) => pause !== null) ?? null
    if (hasProblems(problems)) {
      if (dialog.value)
        dialog.value = {
          ...dialog.value,
          ...problems,
          through: countIsKnown(report.done.length, report.failed) ? report.done.length : undefined,
          progress: null,
          stoppable: false,
          finished: true,
        }
      return
    }
    dialog.value = null
    opts.onSettled?.()
  }

  function cancel() {
    if (busy.value) {
      if (dialog.value?.stoppable) controller?.abort()
      return
    }
    const settled = dialog.value?.finished === true
    dialog.value = null
    if (settled) opts.onSettled?.()
  }

  onMounted(load)
  usePauseRetry(() => usagePause.value, askUseAgain)
  usePauseRetry(() => (dialog.value?.finished ? null : (dialog.value?.pause ?? null)), recheck)
  useJobReload({
    collection: () => 'media',
    holding: () => busy.value || dialog.value !== null || selection.selected.size > 0,
    reload: async () => {
      await load()
      return true
    },
  })
  onMediaChanged(async () => {
    await load()
    opts.onSettled?.()
  })

  return {
    items,
    total,
    page,
    perPage,
    maxLimit,
    totalPages,
    loading,
    busy,
    error,
    dialog,
    selection,
    inUse,
    usagePause,
    startFailure: jobs.failure,
    canRestore,
    canPurge,
    canEmpty,
    load,
    setPage,
    setPerPage,
    restore,
    askPurge,
    again,
    askEmpty,
    askUseAgain,
    recheck,
    confirm,
    cancel,
  }
}
