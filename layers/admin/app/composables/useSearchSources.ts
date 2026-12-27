import { titleText } from '#kestrel-core/app/utils/title-text'
import { readPages } from '../utils/list-reader'
import { computed, onUnmounted, shallowRef, watch, type Ref } from 'vue'
import type { ListPage, MediaItem } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import {
  selectEntries,
  SEARCH_MAX_LISTED,
  SEARCH_PER_GROUP,
  type SearchEntry,
  type SearchSelection,
} from '../utils/admin-search'
import { titleKeyOf } from '../utils/record-title'
import { sharedRecordList, type ListedRecord } from '../utils/record-lists'
import { fileInLibrary, folderOrigin } from '../utils/library'
import { pathIn } from '../utils/list-cell'
import { humanizeFieldName } from '../utils/humanize'
import { statusHint } from '../utils/workflow-status'
import { resolveLocalized } from '#kestrel-admin/utils/localized'
import { isSystemFeatureTab, useSystemTabs } from './useSystemTabs'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useRailCollections } from '#kestrel-admin/composables/useRailCollections'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { useT } from '#kestrel-admin/composables/useT'

const MEDIA_DELAY_MS = 250

/** A source that could not be searched: its name as the admin shows it and what its request threw. */
export interface SearchFailure {
  name: string
  error: unknown
}

type Source = { status: 'loading' | 'done' | 'failed'; entries: SearchEntry[]; truncated: boolean; error?: unknown }

/**
 * What the admin search looks through, for the caller's capabilities only: the admin sections they can open, every
 * document of each collection whose list they may read, and media files by name. Documents are read once per opening,
 * on the first search text, through the shared record lists and filtered here; media is asked from the server by name. A source that fails is
 * reported by name and does not stop the others.
 */
export function useSearchSources(open: Ref<boolean>, query: Ref<string>) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { collections } = useCollections()
  const { primary } = useContentLocales()
  const { mediaOrder } = useSeenFields()
  const { visibleTabs } = useSystemTabs()
  const { t, lang } = useT()

  const pluralOf = (c: AdminCollection) => resolveLocalized(c.label?.plural, lang.value) ?? humanizeFieldName(c.name)
  const singularOf = (c: AdminCollection) =>
    resolveLocalized(c.label?.singular, lang.value) ?? humanizeFieldName(c.name)

  const railCollections = useRailCollections()
  const sections = computed<SearchEntry[]>(() => {
    const group = t('search.groupSections')
    const entry = (key: string, label: string, to: string, detail?: string): SearchEntry => ({
      key: `section:${key}`,
      group,
      label,
      to,
      ...(detail ? { detail } : {}),
    })
    const system = visibleTabs.value.map((id) => {
      const collection = isSystemFeatureTab(id) ? undefined : collections.value.find((c) => c.name === id)
      return entry(
        `system:${id}`,
        collection === undefined ? t(`system.tabs.${id}`) : singularOf(collection),
        `/admin/system?tab=${encodeURIComponent(id)}`,
        t('nav.system'),
      )
    })
    return [
      entry('dashboard', t('nav.dashboard'), '/admin'),
      ...railCollections.value.map((c) => entry(c.name, pluralOf(c), `/admin/${encodeURIComponent(c.name)}`)),
      ...(capabilities.has('listMediaFolders') ? [entry('media', t('media.title'), '/admin/media')] : []),
      ...(capabilities.has('insightsManifest') ? [entry('insights', t('nav.insights'), '/admin/insights')] : []),
      ...system,
    ]
  })

  const searchable = computed(() =>
    collections.value.filter((c) => c.mode === 'multi' && c.nav !== false && capabilities.hasVerb(c.name, 'listAll')),
  )
  const documents = shallowRef<Record<string, Source>>({})
  let generation = 0

  function pathLine(
    collection: AdminCollection,
    path: string,
    slug: string,
    title: string,
    live: boolean,
  ): Partial<SearchEntry> {
    if (path) return { detail: path, ...(slug ? { alias: slug } : {}) }
    if (collection.routed)
      return { note: live ? t('tree.noPath') : t('search.notPublished'), ...(slug ? { alias: slug } : {}) }
    return slug && slug !== title ? { detail: slug } : {}
  }

  function entriesOf(collection: AdminCollection, records: ListedRecord[], locale: string | undefined): SearchEntry[] {
    const group = pluralOf(collection)
    const titleKey = titleKeyOf(collection.fields)
    const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
    return records.map((record) => {
      const title = titleKey === undefined ? '' : titleText(record[titleKey]).trim()
      const slug = text(record.slug)
      const path = pathIn(record._paths, locale)
      const hint = statusHint(collection, record, lang.value, t)
      const line = pathLine(collection, path, slug, title, hint === undefined)
      const status = collection.workflow === undefined ? undefined : record[collection.workflow.field]
      const draft =
        collection.workflow !== undefined &&
        (status === undefined || status === '' || status === collection.workflow.draft)
      return {
        key: `document:${collection.name}:${record.id}`,
        group,
        label: title || slug || t('common.untitled'),
        ...line,
        ...(hint === undefined || (line.note !== undefined && draft) ? {} : { hint }),
        to: `/admin/${encodeURIComponent(collection.name)}/${encodeURIComponent(record.id)}`,
      }
    })
  }

  async function listPages(collection: AdminCollection, locale: string | undefined): Promise<ListedRecord[]> {
    const keep = [
      ...new Set(
        ['id', 'slug', '_paths', titleKeyOf(collection.fields), collection.workflow?.field].filter(
          (key): key is string => key !== undefined,
        ),
      ),
    ]
    const read = await readPages<ListedRecord>(api, {
      route: capabilities.verbRoute(collection.name, 'listAll'),
      maxLimit: capabilities.verbMaxLimit(collection.name, 'listAll'),
      query: { sort: '-updatedAt', ...(locale ? { locale } : {}) },
      keep: (doc) => {
        const record: ListedRecord = { id: doc.id }
        for (const key of keep) record[key] = doc[key]
        return record
      },
      most: SEARCH_MAX_LISTED,
    })
    return read?.rows ?? []
  }

  function loadDocuments(only?: readonly string[]) {
    const mine = generation
    for (const collection of searchable.value) {
      if (only !== undefined && !only.includes(collection.name)) continue
      const name = collection.name
      const locale = collection.translatable ? primary.value : undefined
      const settle = (source: Source) => {
        if (mine === generation) documents.value = { ...documents.value, [name]: source }
      }
      settle({ status: 'loading', entries: [], truncated: false })
      sharedRecordList(JSON.stringify(['admin-search', name, locale]), () =>
        listPages(collection, locale),
      ).records.then(
        (records) =>
          settle({
            status: 'done',
            entries: entriesOf(collection, records, locale),
            truncated: records.length >= SEARCH_MAX_LISTED,
          }),
        (error: unknown) => settle({ status: 'failed', entries: [], truncated: false, error }),
      )
    }
  }

  const media = shallowRef<{
    query: string
    status: 'loading' | 'done' | 'failed'
    entries: SearchEntry[]
    capped: boolean
    error?: unknown
  } | null>(null)
  let mediaTimer: ReturnType<typeof setTimeout> | null = null
  let mediaRun = 0

  function clearMediaTimer() {
    if (mediaTimer !== null) clearTimeout(mediaTimer)
    mediaTimer = null
  }

  async function searchMedia(text: string) {
    const mine = ++mediaRun
    media.value = { query: text, status: 'loading', entries: [], capped: false }
    try {
      const page = await api<ListPage<MediaItem>>(capabilities.route('listMedia'), {
        query: { q: text, limit: SEARCH_PER_GROUP + 1, sort: mediaOrder(), locale: primary.value },
      })
      if (mine !== mediaRun) return
      const group = t('media.title')
      const entries = page.items.slice(0, SEARCH_PER_GROUP).map((file): SearchEntry => ({
        key: `media:${file.id}`,
        group,
        label: file.filename,
        detail: folderOrigin(file.folder, t('media.topLevel')),
        to: fileInLibrary(file.id),
      }))
      media.value = { query: text, status: 'done', entries, capped: page.items.length > SEARCH_PER_GROUP }
    } catch (error) {
      if (mine === mediaRun) media.value = { query: text, status: 'failed', entries: [], capped: false, error }
    }
  }

  function scheduleMedia() {
    clearMediaTimer()
    const text = query.value.trim()
    if (!open.value || text === '' || !capabilities.has('listMedia')) {
      mediaRun++
      media.value = null
      return
    }
    if (media.value?.query === text && media.value.status === 'done') return
    media.value = { query: text, status: 'loading', entries: [], capped: false }
    mediaTimer = setTimeout(() => {
      mediaTimer = null
      void searchMedia(text)
    }, MEDIA_DELAY_MS)
  }

  let documentsRequested = false
  function ensureDocuments() {
    if (documentsRequested || !open.value || query.value.trim() === '') return
    documentsRequested = true
    loadDocuments()
  }

  const stopOpen = watch(
    open,
    (isOpen) => {
      generation++
      documentsRequested = false
      documents.value = {}
      if (!isOpen) {
        clearMediaTimer()
        mediaRun++
        media.value = null
      }
    },
    { immediate: true },
  )
  const stopQuery = watch([query, open], () => {
    ensureDocuments()
    scheduleMedia()
  })
  onUnmounted(() => {
    stopOpen()
    stopQuery()
    clearMediaTimer()
    generation++
    mediaRun++
  })

  const selection = computed<SearchSelection>(() => {
    const text = query.value.trim()
    if (text === '') return selectEntries('', sections.value, Number.POSITIVE_INFINITY)
    const own = selectEntries(text, [
      ...searchable.value.flatMap((c) => documents.value[c.name]?.entries ?? []),
      ...sections.value,
    ])
    if (media.value === null || media.value.query !== text) return own
    const files = media.value.entries
    const split = own.entries.findIndex((entry) => entry.key.startsWith('section:'))
    const entries =
      split === -1
        ? [...own.entries, ...files]
        : [...own.entries.slice(0, split), ...files, ...own.entries.slice(split)]
    return { entries, capped: own.capped || media.value.capped }
  })

  const loading = computed(
    () =>
      Object.values(documents.value).some((source) => source.status === 'loading') || media.value?.status === 'loading',
  )
  const failed = computed<SearchFailure[]>(() => [
    ...searchable.value.flatMap((c) =>
      documents.value[c.name]?.status === 'failed'
        ? [{ name: pluralOf(c), error: documents.value[c.name]?.error }]
        : [],
    ),
    ...(media.value?.status === 'failed' ? [{ name: t('media.title'), error: media.value.error }] : []),
  ])
  const truncated = computed(() =>
    searchable.value.filter((c) => documents.value[c.name]?.truncated === true).map(pluralOf),
  )

  function retry() {
    loadDocuments(searchable.value.filter((c) => documents.value[c.name]?.status === 'failed').map((c) => c.name))
    if (media.value?.status === 'failed') {
      media.value = null
      scheduleMedia()
    }
  }

  return { selection, loading, failed, truncated, retry }
}
