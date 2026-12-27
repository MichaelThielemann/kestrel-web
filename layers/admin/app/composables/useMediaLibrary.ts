import { ref, computed, watch, onMounted } from 'vue'
import { heldAccount } from '../utils/account-state'
import { useRoute, useRouter } from '#imports'
import type { ListPage, MediaFolder, MediaItem } from '#kestrel-admin/types/api'
import { DEFAULT_PER_PAGE, clampPerPage } from '#kestrel-admin/utils/kestrel'
import { parentFolder, folderCounts, childFolders, type LibraryItem, type MediaTypeFilter } from '../utils/library'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { toApiError } from '#kestrel-core/app/utils/api-error'
import { acceptTypeFilter } from '#kestrel-admin/utils/media-accept'
import { mediaAcceptPatterns, type MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { useT } from '#kestrel-admin/composables/useT'

const VIEW_KEY = 'kestrel-media-view'
const LAST_FOLDER_KEY = 'kestrel-media-last-folder'

const TEXT_FIELDS: ReadonlySet<string> = new Set(['alt', 'title', 'description'])

function refusesTextSearch(e: unknown): boolean {
  const err = toApiError(e)
  return (
    err.status === 400 &&
    err.code === 'VALIDATION' &&
    err.details?.reason === 'unreadable-field' &&
    TEXT_FIELDS.has(String(err.details.field))
  )
}

export type SortField = 'filename' | 'size' | 'createdAt'

const lastFolderKey = (): string =>
  heldAccount.value === null ? LAST_FOLDER_KEY : `${LAST_FOLDER_KEY}:${heldAccount.value}`

export function getLastMediaFolder(): string {
  if (!import.meta.client) return ''
  try {
    return localStorage.getItem(lastFolderKey()) ?? ''
  } catch {
    return ''
  }
}

function rememberMediaFolder(path: string): void {
  if (!import.meta.client) return
  try {
    localStorage.setItem(lastFolderKey(), path)
    // eslint-disable-next-line no-empty
  } catch {}
}

export function useMediaLibrary(opts: { urlSync?: boolean; accept?: MediaAccept; initialFolder?: string } = {}) {
  const urlSync = opts.urlSync ?? true
  const accept = opts.accept ?? 'any'
  const acceptPatterns = mediaAcceptPatterns(accept)

  const api = useAdminApi()
  const capabilities = useCapabilities()
  const route = useRoute()
  const router = useRouter()
  const { t } = useT()

  const { primary: displayLocale } = useContentLocales()

  const folder = ref<string>(
    urlSync && typeof route.query.folder === 'string' ? route.query.folder : (opts.initialFolder ?? ''),
  )
  rememberMediaFolder(folder.value)
  const files = ref<MediaItem[]>([])
  const total = ref(0)
  const folderList = ref<MediaFolder[]>([])
  const rootTotal = ref<number | null>(null)
  const foldersAvailable = computed(() => capabilities.has('listMediaFolders'))

  const typeFilter = ref<MediaTypeFilter>(acceptTypeFilter(acceptPatterns))

  const search = ref('')
  const { mediaOrder } = useSeenFields()
  const chosenSort = ref<string | null>(null)
  const sort = computed<string>({
    get: () => chosenSort.value ?? mediaOrder(),
    set: (value) => {
      chosenSort.value = value
    },
  })
  const view = ref<'grid' | 'table'>('grid')
  const page = ref(1)
  const maxLimit = computed(() => capabilities.maxLimit('listMedia'))
  const chosenPerPage = ref(DEFAULT_PER_PAGE)
  const perPage = computed(() => clampPerPage(chosenPerPage.value, maxLimit.value))
  const loading = ref(false)
  const loaded = ref(false)
  const searchActive = computed(() => search.value.trim() !== '')
  const searchListed = ref(false)
  const searchNamesOnly = ref(false)
  const error = ref<DisplayText | null>(null)
  const loadFailed = ref(false)
  let token = 0
  let latestFiles: Promise<void> = Promise.resolve()

  if (import.meta.client) {
    const v = localStorage.getItem(VIEW_KEY)
    if (v === 'grid' || v === 'table') view.value = v
  }

  const counts = computed(() => folderCounts(folderList.value))
  const allFolderPaths = computed(() => [...counts.value.keys()].sort())
  const folders = computed(() => childFolders(counts.value, folder.value))
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / perPage.value)))

  const items = computed<LibraryItem[]>(() => {
    const sortedFolders = [...folders.value].sort((a, b) => a.name.localeCompare(b.name))
    return [
      ...(searchActive.value ? [] : sortedFolders).map((f) => ({ type: 'folder' as const, folder: f })),
      ...files.value.map((f) => ({ type: 'file' as const, file: f })),
    ]
  })

  const parentPath = computed(() => (searchActive.value ? null : parentFolder(folder.value)))

  function checkFolder() {
    error.value = folder.value !== '' && !counts.value.has(folder.value) ? t('media.folderNotFound') : null
  }

  async function fetchFolders() {
    if (!capabilities.has('listMediaFolders')) {
      folderList.value = []
      return
    }
    folderList.value = await api<MediaFolder[]>(capabilities.route('listMediaFolders'))
  }

  async function fetchRootTotal() {
    try {
      rootTotal.value = (await api<ListPage<MediaItem>>(capabilities.route('listMedia'), { query: { limit: 1 } })).total
    } catch {
      rootTotal.value = null
    }
  }

  watch(searchActive, () => {
    files.value = []
  })

  function fetchFiles(): Promise<void> {
    latestFiles = loadFiles(++token)
    return latestFiles
  }

  function hitsQuery(withTexts: boolean): Record<string, unknown> {
    const q = search.value.trim()
    return {
      ...(q ? { q, ...(withTexts ? { texts: true } : {}) } : { folder: folder.value }),
      locale: displayLocale.value,
      ...(typeFilter.value === 'all' ? {} : { type: typeFilter.value }),
    }
  }

  async function loadFiles(my: number): Promise<void> {
    loading.value = true
    error.value = null
    loadFailed.value = false
    try {
      const q = search.value.trim()

      const listPage = (withTexts: boolean) =>
        api<ListPage<MediaItem>>(capabilities.route('listMedia'), {
          query: {
            ...hitsQuery(withTexts),
            limit: perPage.value,
            offset: (page.value - 1) * perPage.value,
            sort: sort.value,
          },
        })
      let namesOnly = false
      const page1 = await listPage(q !== '').catch((e: unknown) => {
        if (q !== '' && refusesTextSearch(e)) {
          namesOnly = true
          return listPage(false)
        }
        throw e
      })
      if (my !== token) return await latestFiles
      const last = Math.max(1, Math.ceil(page1.total / perPage.value))
      if (!page1.items.length && page.value > last) {
        page.value = last
        await fetchFiles()
        return
      }
      files.value = page1.items
      total.value = page1.total
      searchListed.value = q !== ''
      searchNamesOnly.value = namesOnly
      loaded.value = true
      checkFolder()
    } catch (e) {
      if (my !== token) return await latestFiles
      failLoad(e)
    } finally {
      if (my === token) loading.value = false
    }
  }

  function failLoad(e: unknown) {
    error.value = apiErrorDisplay(t, e, t('media.loadError'))
    loadFailed.value = true
  }

  async function fetchLibrary() {
    try {
      await fetchFolders()
    } catch (e) {
      if (loaded.value && error.value === null) throw e
      token++
      loading.value = false
      failLoad(e)
      return
    }
    if (folder.value !== '' && !counts.value.has(folder.value)) {
      folder.value = ''
      rememberMediaFolder('')
    }
    await fetchFiles()
    if (foldersAvailable.value) void fetchRootTotal()
  }

  function navigate(path: string) {
    if (path === folder.value) return
    if (urlSync) return router.push({ query: path ? { folder: path } : {} })
    search.value = ''
    folder.value = path
    rememberMediaFolder(path)
    page.value = 1
    checkFolder()
    void fetchFiles()
  }

  function setSearch(s: string) {
    search.value = s
    page.value = 1
    void fetchFiles()
  }

  function setTypeFilter(v: MediaTypeFilter) {
    if (accept === 'image') return
    typeFilter.value = v
    page.value = 1
    void fetchFiles()
  }

  function setView(v: 'grid' | 'table') {
    view.value = v
    if (import.meta.client) localStorage.setItem(VIEW_KEY, v)
  }

  function setSort(field: string) {
    sort.value = sort.value === field ? `-${field}` : field
    page.value = 1
    void fetchFiles()
  }

  function chooseSort(value: string) {
    if (value === sort.value) return
    sort.value = value
    page.value = 1
    void fetchFiles()
  }

  function setPage(p: number) {
    page.value = p
    void fetchFiles()
  }
  function setPerPage(n: number) {
    chosenPerPage.value = n
    page.value = 1
    void fetchFiles()
  }

  if (urlSync) {
    watch(
      () => route.query.folder,
      (q) => {
        if (route.query.trash !== undefined) return
        const next = typeof q === 'string' ? q : ''
        if (next === folder.value) return
        search.value = ''
        folder.value = next
        rememberMediaFolder(next)
        page.value = 1
        checkFolder()
        void fetchFiles()
      },
    )
  }

  onMounted(() => fetchLibrary())

  return {
    folder,
    folders,
    files,
    search,
    sort,
    view,
    loading,
    loaded,
    error,
    searchActive,
    searchListed,
    searchNamesOnly,
    loadFailed,
    page,
    perPage,
    maxLimit,
    total,
    totalPages,
    typeFilter,
    accept,
    acceptPatterns,
    items,
    parentPath,
    allFolderPaths,
    counts,
    rootTotal,
    foldersAvailable,
    /** What the listed files are read with, without a page and an order. */
    hitsQuery: () => hitsQuery(!searchNamesOnly.value),
    fetchLibrary,
    navigate,
    setSearch,
    setView,
    setSort,
    chooseSort,
    setPage,
    setPerPage,
    setTypeFilter,
  }
}
