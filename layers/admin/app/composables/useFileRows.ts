import { computed, onUnmounted, shallowRef, watch } from 'vue'
import { fileReason } from '../utils/bulk-files'
import { failedItem } from '../utils/bulk-jobs'
import { entryFailure } from '../utils/bulk-result'
import { fileInLibrary } from '../utils/library'
import type { JobRows, JobRowsOptions } from '#kestrel-admin/composables/useEntryRows'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { locateMedia, type MediaLocation } from '#kestrel-admin/composables/useMediaTrash'
import { useT } from '#kestrel-admin/composables/useT'

/**
 * The rows of a job on files. A file goes by the name it was started with, else by the one it has in the library or in
 * the trash now, and leads there; one in neither place has no link. It reads as deleted only where the server said that
 * the file is gone or the job deleted it.
 */
export function useFileRows({ verb, origin, result }: JobRowsOptions): JobRows {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { t } = useT()
  const found = shallowRef<ReadonlyMap<string, MediaLocation | null>>(new Map())
  let there = true

  const nameOf = (id: string) => origin()?.names[id]
  const purges = () => verb().kind === 'purge'
  const failed = computed(() =>
    (result.value?.failures ?? []).map((failure) => {
      const item = failedItem(failure)
      return { ...entryFailure(item, fileReason(t, item, verb())), triable: failure.retryable }
    }),
  )
  const unnamed = computed(() =>
    [
      ...failed.value.filter((failure) => failure.gone !== true).map((failure) => failure.id),
      ...(result.value?.left ?? []),
    ].filter((id) => nameOf(id) === undefined && !found.value.has(id)),
  )

  const stop = watch(
    () => unnamed.value.join(),
    async (asked) => {
      if (asked === '') return
      const ids = asked.split(',')
      const names = await locateMedia(api, capabilities, ids).catch(() => undefined)
      if (there && names !== undefined)
        found.value = new Map([
          ...found.value,
          ...ids.map((id): [string, MediaLocation | null] => [id, names.get(id) ?? null]),
        ])
    },
    { immediate: true },
  )
  onUnmounted(() => {
    there = false
    stop()
  })

  function shown(id: string, gone = false) {
    const known = found.value.get(id)
    const own = nameOf(id)
    if (gone) return { id, name: own ?? t('bulkJob.files.deleted') }
    if (own === undefined && known === null) return { id, name: t('bulkJob.files.unnamed') }
    const trashed = known?.trashed ?? (purges() && capabilities.has('listMediaTrash'))
    return {
      id,
      name: own ?? known?.name ?? t('bulkJob.files.unnamed'),
      to: trashed ? '/admin/media?trash=1' : fileInLibrary(id),
    }
  }

  return {
    rows: computed(() =>
      failed.value.map((failure) => ({
        ...failure,
        ...shown(failure.id, failure.gone === true || (purges() && failure.written === true)),
      })),
    ),
    left: computed(() => (result.value?.left ?? []).map((id) => shown(id))),
  }
}
