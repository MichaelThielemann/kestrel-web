import { computed, onUnmounted, shallowRef, watch } from 'vue'
import { fileReason } from '../utils/bulk-files'
import { failedItem } from '../utils/bulk-jobs'
import { entryFailure } from '../utils/bulk-result'
import { lookUpMedia } from '../utils/media-lookup'
import type { JobRows, JobRowsOptions } from '#kestrel-admin/composables/useEntryRows'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { findTrashed } from '#kestrel-admin/composables/useMediaTrash'
import { useT } from '#kestrel-admin/composables/useT'

interface Found { name: string, trashed: boolean }

/**
 * The rows of a job on files. A file goes by the name it was started with, else by the one it has in the library or in
 * the trash now, and leads there; one in neither place has no link. It reads as deleted only where the server said that
 * the file is gone or the job deleted it.
 */
export function useFileRows({ verb, origin, result }: JobRowsOptions): JobRows {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { t } = useT()
  const found = shallowRef<ReadonlyMap<string, Found | null>>(new Map())
  let there = true

  const nameOf = (id: string) => origin()?.names[id]
  const purges = () => verb().kind === 'purge'
  const failed = computed(() => (result.value?.failures ?? []).map((failure) => {
    const item = failedItem(failure)
    return { ...entryFailure(item, fileReason(t, item, verb())), triable: failure.retryable }
  }))
  const unnamed = computed(() => [...failed.value.filter((failure) => failure.gone !== true).map((failure) => failure.id), ...(result.value?.left ?? [])].filter((id) => nameOf(id) === undefined && !found.value.has(id)))

  async function lookUp(ids: readonly string[]): Promise<Map<string, Found | null>> {
    const names = new Map<string, Found | null>()
    if (capabilities.has('listMedia')) for (const item of await lookUpMedia(api, capabilities.route('listMedia'), ids)) names.set(item.id, { name: item.filename, trashed: false })
    const trashed = await findTrashed(api, capabilities, ids.filter((id) => !names.has(id)))
    for (const id of ids) if (!names.has(id)) names.set(id, trashed.has(id) ? { name: trashed.get(id) ?? '', trashed: true } : null)
    return names
  }

  const stop = watch(() => unnamed.value.join(), async (asked) => {
    if (asked === '') return
    const names = await lookUp(asked.split(',')).catch(() => undefined)
    if (there && names !== undefined) found.value = new Map([...found.value, ...names])
  }, { immediate: true })
  onUnmounted(() => {
    there = false
    stop()
  })

  const inLibrary = (id: string) => `/admin/media?file=${encodeURIComponent(id)}`
  function shown(id: string, gone = false) {
    const known = found.value.get(id)
    const own = nameOf(id)
    if (gone) return { id, name: own ?? t('bulkJob.files.deleted') }
    if (own === undefined && known === null) return { id, name: t('bulkJob.files.unnamed') }
    const trashed = known?.trashed ?? (purges() && capabilities.has('listMediaTrash'))
    return { id, name: own ?? known?.name ?? t('bulkJob.files.unnamed'), to: trashed ? '/admin/media?trash=1' : inLibrary(id) }
  }

  return {
    rows: computed(() => failed.value.map((failure) => ({ ...failure, ...shown(failure.id, failure.gone === true || (purges() && failure.written === true)) }))),
    left: computed(() => (result.value?.left ?? []).map((id) => shown(id))),
  }
}
