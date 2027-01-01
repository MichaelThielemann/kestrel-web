import {
  computed,
  nextTick,
  onMounted,
  onScopeDispose,
  ref,
  shallowRef,
  toRaw,
  toValue,
  unref,
  useId,
  watch,
  type ComputedRef,
  type Ref,
} from 'vue'
import { dataFilePath, type DataItem } from '@michaelthielemann/kestrel-delivery-static/data-format'
import { locales } from '~~/shared/model'
import type data from '#kestrel/consumer-data'
import type fieldTypes from '#kestrel/field-types'
import type { DataItemOf } from '#kestrel/collections-ui'
import { boundaryCast } from '#kestrel-core/app/utils/cast'
import type { CollectionDataStatus, CollectionDataUse, CollectionTextPath } from '../utils/collection-data-options'
import {
  orderByField,
  readEntries,
  textAt,
  valueAt,
  type CollectionEntries,
  type ReadPart,
} from '../utils/collection-items'
import { dataFileReader } from '../utils/data-files'
import { useEntryAnchor } from '../utils/entry-anchor'
import { releaseErrorKey } from '../release-error-key'
import { reportLargeList, reportRequestProblem, requestFailure } from '../utils/render-problems'
import { loadSearchEngine } from '../utils/search-engine'
import { MissingDataError, servedDataReader } from '../utils/served-data'
import {
  createSiteSearchIndex,
  markHtml,
  markTerms,
  normalizeSearchToken,
  runSiteSearch,
  type SearchSegment,
  type SiteSearchIndex,
} from '../utils/site-search'
import { useSiteLocale } from './useSite'

/** The name of a collection `shared/data.ts` publishes. */
export type CollectionDataName = keyof (typeof data)['collections'] & string

/** One entry of a published collection, with the fields `shared/data.ts` names. */
export type CollectionDataItem<Name extends CollectionDataName> = DataItemOf<typeof data, Name, typeof fieldTypes>

/** What `useCollectionData()` returns. */
export interface CollectionDataResult<Item> {
  /** The listed entries. They stay while more are loaded and when that fails; only for a `filter` or `query` whose entries could not be loaded there are none. */
  items: ComputedRef<readonly Item[]>
  /** The first listed entry, which is the only one of a collection of kind `single`. */
  item: ComputedRef<Item | null>
  /** How many entries `filter` and `query` leave, shown or not. */
  total: ComputedRef<number>
  status: ComputedRef<CollectionDataStatus>
  /** Why `status` is `error`. */
  error: ComputedRef<Error | null>
  /** Reads the files again: after `error`, or to follow a change while the page is open. The list stays until they are read. Resolves once they are, or once that failed. */
  refresh: () => Promise<void>
  /** Lists the next `limit` entries. Resolves once they are listed, or once loading them failed. */
  showMore: () => Promise<void>
  /** Shows the list up to an entry by its id and loads what that needs, for a link to the entry. Resolves to whether the list has it: `filter` or `query` may leave it out. */
  reveal: (id: string) => Promise<boolean>
  /** The words looked up in the texts `search` names; best matches first, from two characters. */
  query: Ref<string>
  /** A text of an entry in segments, those `query` found marked; rich text without its markup. */
  marked: (item: Item, path: CollectionTextPath<Item>) => SearchSegment[]
  /** A rich text of an entry for `<KestrelRichtext>`, with the words `query` found in `<mark>`. */
  markedHtml: (item: Item, path: CollectionTextPath<Item>) => string
  /** The `id` for the element of an entry, with the option `anchor`. Of several lists of the collection on a page only the first gets it. */
  anchorOf: (item: Item) => string | undefined
}

interface CollectionView extends CollectionEntries {
  matching: number
}

interface BuiltIndex {
  of: readonly DataItem[]
  engine: SiteSearchIndex
}

interface Listed {
  items: readonly DataItem[]
  order: readonly DataItem[]
}

const SEARCH_AFTER_MS = 150
const SEARCH_FROM = 2
const MATCHING = { prefix: true, fuzzy: 0.2, infix: true, boost: { title: 4, headings: 2, description: 1.5, text: 1 } }

/**
 * Lists the entries of a collection from the data files of the export, without a request to the API. The server render
 * carries the first entries in the page. The browser loads the files only when more is asked for: by `showMore()`,
 * another order, a query, or, once the page is shown, a `filter` or a compare function, since those need every entry.
 * It needs no `await` and renders nothing.
 *
 * `const { items } = useCollectionData('team')`
 */
export function useCollectionData<Name extends CollectionDataName>(
  name: Name,
  options: CollectionDataUse<CollectionDataItem<Name>> = {},
): CollectionDataResult<CollectionDataItem<Name>> {
  const {
    filter,
    clearFilter,
    sort,
    limit = Number.POSITIVE_INFINITY,
    search = [],
    anchor,
  } = boundaryCast<CollectionDataUse<DataItem> & { search?: readonly string[] }>(options, 'host')
  const compare = typeof sort === 'function' ? sort : undefined
  const orderNow = (): string => (typeof sort === 'function' ? '' : String(unref(sort) ?? ''))
  const needsAll = (): boolean => filter !== undefined || compare !== undefined || orderNow() !== ''
  const followsRefs = filter !== undefined || compare !== undefined

  const nuxtApp = useNuxtApp()
  const siteLocale = useSiteLocale()
  const locale = computed(() => toValue(options.locale) || siteLocale.value || 'und')
  const route = useRoute().path
  const reader = import.meta.client ? dataFileReader(nuxtApp, useRuntimeConfig().app.baseURL) : undefined

  function arrange(items: readonly DataItem[], field = orderNow()): readonly DataItem[] {
    const listed = filter ? items.filter((item) => filter(item)) : items
    const order = compare ?? (field === '' ? undefined : orderByField(field, locale.value))
    return order ? [...listed].sort(order) : listed
  }

  const read = (count: number, again = false): Promise<CollectionEntries | null> => {
    const readPart: ReadPart = reader
      ? (part, renew) => reader.read(dataFilePath(name, locale.value, part), renew)
      : servedDataReader(name, locale.value, locales, (path) => $fetch<unknown>(path))
    return readEntries(readPart, count, again)
  }

  const own = followsRefs ? `:${useId()}` : ''
  const firstOrder = orderNow()
  const viewKey = computed(() => {
    const key = `data:${name}:${locale.value}:${Number.isFinite(limit) ? limit : ''}:${firstOrder}${own}`
    if (followsRefs && import.meta.client && !nuxtApp.isHydrating)
      Reflect.deleteProperty(toRaw(nuxtApp.static.data), key)
    return key
  })
  const {
    data: view,
    error: viewError,
    status: viewStatus,
  } = useAsyncData<CollectionView | null>(
    viewKey,
    async () => {
      try {
        const ordered = followsRefs || firstOrder !== ''
        const found = await read(ordered ? Number.POSITIVE_INFINITY : limit)
        if (found === null) return null
        const listed = arrange(found.items, firstOrder)
        const items = Number.isFinite(limit) ? listed.slice(0, limit) : listed
        if (import.meta.server && !Number.isFinite(limit)) reportLargeList(nuxtApp, name, items.length, route)
        return {
          items,
          matching: ordered ? listed.length : found.total,
          complete: found.complete && !ordered && items.length === found.items.length,
          total: found.total,
        }
      } catch (error) {
        if (import.meta.server) reportRequestProblem(nuxtApp, `data "${name}"`, route, requestFailure(error), error)
        if (error instanceof MissingDataError) return null
        throw error
      }
    },
    { default: () => null },
  )
  releaseErrorKey(nuxtApp, viewKey)

  const loaded = shallowRef<CollectionEntries | null>(null)
  const shown = ref(limit)
  const query = ref('')
  const searched = ref('')
  const index = shallowRef<BuiltIndex | null>(null)
  const asking = ref(false)
  const failure = shallowRef<Error | null>(null)
  const gone = ref(false)
  const answered = ref(false)
  let wanted = 0
  let latest = Promise.resolve()
  let run = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  const entries = computed<CollectionEntries | null>(() => {
    const held = loaded.value ?? view.value
    return held !== null && (held.complete || (loaded.value !== null && !needsAll())) ? held : null
  })
  const arranged = computed(() => (entries.value ? arrange(entries.value.items) : null))
  const matches = computed(() => {
    const built = index.value
    if (searched.value === '' || built === null || built.of !== entries.value?.items) return null
    const listed = new Set(arranged.value)
    return runSiteSearch(built.engine, searched.value, MATCHING, (position) => listed.has(built.of[position]!)).map(
      (match) => ({ item: built.of[match.position]!, terms: match.terms }),
    )
  })
  const termsOf = computed(() => new Map(matches.value?.map(({ item, terms }) => [item.id, terms])))

  const held = computed(() => arranged.value ?? (loaded.value ?? view.value)?.items ?? [])
  const isUnknown = computed(
    () =>
      matches.value === null &&
      (failure.value !== null || gone.value) &&
      (searched.value !== '' || (filter !== undefined && !held.value.every((item) => filter(item)))),
  )
  const listed = computed(() => (isUnknown.value ? [] : (matches.value?.map(({ item }) => item) ?? held.value)))
  const items = computed(() => (Number.isFinite(shown.value) ? listed.value.slice(0, shown.value) : listed.value))
  const total = computed(() => {
    if (isUnknown.value) return 0
    if (matches.value) return matches.value.length
    if (entries.value === null) return view.value?.matching ?? 0
    return entries.value.complete ? (arranged.value?.length ?? 0) : entries.value.total
  })
  const error = computed(() =>
    asking.value
      ? null
      : (failure.value ??
        (viewError.value && !answered.value ? new Error(viewError.value.message, { cause: viewError.value }) : null)),
  )
  const status = computed<CollectionDataStatus>(() => {
    if (error.value) return 'error'
    if (asking.value || viewStatus.value === 'idle' || viewStatus.value === 'pending') return 'loading'
    return gone.value || (loaded.value ?? view.value) === null ? 'unavailable' : 'ready'
  })

  const needed = (): number => (searched.value === '' ? Math.max(shown.value, wanted) : Number.POSITIVE_INFINITY)
  const holdsEnough = (): boolean => {
    const held = loaded.value
    if ((held ?? view.value)?.complete) return true
    if (held) return !needsAll() && held.items.length >= Math.min(needed(), held.total)
    return (
      view.value !== null &&
      !followsRefs &&
      orderNow() === firstOrder &&
      view.value.items.length >= Math.min(needed(), view.value.matching)
    )
  }

  const indexed = (held: CollectionEntries | null): boolean =>
    searched.value === '' || !held?.complete || index.value?.of === held.items

  async function indexOf(held: CollectionEntries | null): Promise<BuiltIndex | null> {
    if (held === null || indexed(held)) return index.value
    const [first = '', ...others] = search
    const documents = held.items.map((item) => ({
      url: '',
      title: textAt(item, first),
      headings: [],
      description: '',
      text: others.map((path) => textAt(item, path)).join('\n'),
    }))
    return {
      of: held.items,
      engine: await createSiteSearchIndex(await loadSearchEngine(), documents, locale.value, normalizeSearchToken),
    }
  }

  async function provide(asked: boolean, again: boolean): Promise<void> {
    const current = ++run
    const enough = !again && holdsEnough()
    asking.value = asked && !(enough && indexed(entries.value))
    try {
      const found = enough ? null : await read(needsAll() ? Number.POSITIVE_INFINITY : needed(), again)
      const built = await indexOf(found ?? entries.value)
      if (current !== run) return
      if (!enough) {
        answered.value = true
        if (found !== null || asked) gone.value = found === null
        loaded.value = found ?? loaded.value
      }
      index.value = built
      failure.value = null
    } catch (cause) {
      if (current === run && asked) failure.value = cause instanceof Error ? cause : new Error(String(cause))
    } finally {
      if (current === run) asking.value = false
    }
  }

  function ensure(asked: boolean, again = false): Promise<void> {
    latest = provide(asked, again)
    return latest
  }

  function startOver(): void {
    shown.value = limit
    wanted = 0
  }

  async function reveal(id: string): Promise<boolean> {
    for (;;) {
      const position = listed.value.findIndex((item) => item.id === id)
      if (position >= 0) {
        shown.value = Math.max(shown.value, position + 1)
        return true
      }
      const held = (loaded.value ?? view.value)?.items.length ?? 0
      if (disposed || entries.value?.complete) return false
      wanted = held + 1
      void ensure(true)
      for (let awaited: Promise<void> | undefined; awaited !== latest;) {
        awaited = latest
        await awaited
      }
      if (
        failure.value !== null ||
        gone.value ||
        (!entries.value?.complete && (loaded.value?.items.length ?? 0) <= held)
      )
        return false
    }
  }

  async function show(id: string): Promise<boolean> {
    if (await reveal(id)) return true
    if (!entries.value?.items.some((item) => item.id === id)) return false
    query.value = ''
    clearFilter?.()
    await nextTick()
    return reveal(id)
  }

  const anchorOf =
    anchor === undefined
      ? () => undefined
      : useEntryAnchor(nuxtApp, { collection: name, pattern: anchor, path: route, show })

  if (import.meta.client) {
    watch(query, () => {
      clearTimeout(timer)
      const next = query.value.trim()
      const lookUp = (): void => {
        searched.value = next.length >= SEARCH_FROM && search.length > 0 ? next : ''
        startOver()
        void ensure(searched.value !== '')
      }
      if (next === '') lookUp()
      else timer = setTimeout(lookUp, SEARCH_AFTER_MS)
    })
    watch(
      (): Listed => {
        const items = (loaded.value ?? view.value)?.items ?? []
        return { items, order: (entries.value ? arranged.value : null) ?? arrange(items) }
      },
      (next, previous) => {
        if (next.items !== previous.items) return
        startOver()
        void ensure(true)
      },
    )
    watch(locale, () => {
      run++
      loaded.value = null
      index.value = null
      failure.value = null
      asking.value = false
      gone.value = false
      answered.value = false
      startOver()
    })
    watch(view, () => {
      if (view.value && !loaded.value) void ensure(searched.value !== '')
    })
    onMounted(() => {
      if (followsRefs)
        onNuxtReady(() => {
          if (!disposed) void ensure(false)
        })
    })
  }

  onScopeDispose(() => {
    disposed = true
    run++
    clearTimeout(timer)
    reader?.release()
  })

  return boundaryCast<CollectionDataResult<CollectionDataItem<Name>>>(
    {
      items,
      item: computed(() => items.value[0] ?? null),
      total,
      status,
      error,
      refresh: (): Promise<void> => ensure(true, true),
      async showMore(): Promise<void> {
        if (!Number.isFinite(limit)) return
        shown.value += limit
        await ensure(true)
      },
      reveal,
      query,
      marked(item: DataItem, path: string): SearchSegment[] {
        const text = textAt(item, path)
        const terms = termsOf.value.get(item.id)
        if (terms && index.value) return markTerms(index.value.engine, text, terms)
        return text === '' ? [] : [{ text, match: false }]
      },
      markedHtml(item: DataItem, path: string): string {
        const html = valueAt(item, path)
        const terms = termsOf.value.get(item.id)
        return terms && index.value ? markHtml(index.value.engine, html, terms) : html
      },
      anchorOf: ({ id }: DataItem) => anchorOf(id),
    },
    'host',
  )
}
