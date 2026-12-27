import { computed, type ComputedRef, type Ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { formatCount } from '../utils/count-format'
import { countMessage } from '../utils/count-message'
import { largestPerPage } from '../utils/kestrel/list-limits'
import type { ApiRoute } from '../utils/capabilities'
import { readPages } from '../utils/list-reader'
import { keepsForUsage, readUse, type MediaUsageFilter } from '../utils/media-use'
import type { useMediaLibrary } from './useMediaLibrary'
import type { MediaSelection } from './useMediaSelection'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useBulkJobs } from '#kestrel-admin/composables/useBulkJobs'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useSelectAll } from '#kestrel-admin/composables/useSelectAll'
import { tooManyHits } from '#kestrel-admin/composables/useSelectionBar'
import { useT } from '#kestrel-admin/composables/useT'

/** What the library does with chosen files; the trash takes any number of them, so that `delete` stands for deleting them for good. */
export type FilesAction = 'move' | 'delete'

const byName = new Intl.Collator([], { numeric: true, sensitivity: 'base' })

/** The button that chooses every file, and its form for a narrow bar; `n` is how many the server lists, which says nothing about how many a filter by use leaves. */
export function selectFilesLabel(
  t: ReturnType<typeof useT>['t'],
  filter: MediaUsageFilter,
  n: string,
): { label: string; short: string } {
  if (filter !== 'all')
    return {
      label: t(filter === 'used' ? 'media.selection.selectAllUsed' : 'media.selection.selectAllUnused'),
      short: t('media.selection.selectAllByUseShort'),
    }
  return { label: t('media.selection.selectAllHits', { n }), short: t('media.selection.selectAllHitsShort', { n }) }
}

/** Chooses every file the library lists, see `useSelectAll`: those of the folder, or of the search, that the filters leave. A filter by use is applied to all of them, which asks for the use of each; none is chosen where that fails. */
export function useMediaSelectAll({
  lib,
  usageFilter,
  files,
  selection,
}: {
  lib: Pick<ReturnType<typeof useMediaLibrary>, 'hitsQuery' | 'maxLimit' | 'total' | 'totalPages'>
  usageFilter: Readonly<Ref<MediaUsageFilter>>
  /** How many files the page shows. */
  files: () => number
  selection: MediaSelection
}): ReturnType<typeof useSelectAll> & {
  /** Whether an action takes that many files at once. */
  takes: (action: FilesAction, count: number) => boolean
  number: ComputedRef<(n: number) => string>
} {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const jobs = useBulkJobs()
  const { schema } = useSchema()
  const { t, lang } = useT()

  const number = computed(() => (n: number) => formatCount(n, lang.value))
  const routes = computed(() => (jobs.available.value ? schema.value?.mediaBulk : undefined))
  const most = () =>
    (routes.value?.move ?? routes.value?.delete) === undefined ? undefined : schema.value?.bulkMaxEntries
  const mostHere = () => largestPerPage(lib.maxLimit.value)
  const runsHere: Parameters<typeof useSelectAll>[0]['runsHere'] = (action) =>
    (action === 'delete' ? routes.value?.delete : routes.value?.move) === undefined

  async function matching(files: readonly MediaItem[], signal: AbortSignal): Promise<readonly MediaItem[]> {
    const filter = usageFilter.value
    if (filter === 'all') return files
    const route: ApiRoute = capabilities.route('mediaReferrersMany')
    const use = await readUse(
      api,
      route,
      files.map(({ id }) => id),
      signal,
    )
    return files.filter((file) => keepsForUsage({ type: 'file', file }, filter, use.get(file.id) ?? null))
  }

  const all = useSelectAll<MediaItem>({
    most,
    mostHere,
    runsHere,
    total: () => lib.total.value,
    shown: files,
    paged: () => lib.totalPages.value > 1,
    sifted: () => usageFilter.value !== 'all',
    chosen: () => selection.chosenFiles.value,
    elsewhere: () => selection.elsewhere.value,
    held: () => selection.count.value,
    choose: (chosen) => selection.chooseFiles([...chosen.values()]),
    chosenText: () => countMessage(t, 'selection.count', selection.count.value),
    changedText: (n, total) => ({
      message:
        usageFilter.value === 'all'
          ? t('reason.mediaSelection.hits-changed', { n, total })
          : t('reason.mediaSelection.hits-moved', { n }),
      fix: t('reason.mediaSelection.hits-changed.fix', {
        button: selectFilesLabel(t, usageFilter.value, number.value(total)).label,
      }),
    }),
    tooManyText: (tooMany) => tooManyHits(t, lang.value, 'mediaSelection', tooMany).message,
    unreadText: () => t('reason.mediaSelection.read-failed'),
    async read(reading) {
      const read = await readPages<MediaItem>(api, {
        route: capabilities.route('listMedia'),
        maxLimit: lib.maxLimit.value,
        query: { ...lib.hitsQuery(), sort: 'createdAt' },
        ...reading,
      })
      if (read === null) return null
      const files = [...(await matching(read.rows, reading.signal))].sort((a, b) =>
        byName.compare(a.filename, b.filename),
      )
      return {
        rows: files.map((file) => [file.id, file] as const),
        total: read.total,
        missing: read.rows.length < read.total,
      }
    },
  })

  return { ...all, number, takes: (action, count) => count <= (runsHere(action) ? mostHere() : (most() ?? count)) }
}
