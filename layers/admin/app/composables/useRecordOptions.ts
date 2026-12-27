import { titleText } from '#kestrel-core/app/utils/title-text'
import { readPages } from '../utils/list-reader'
import { ref, computed, watch } from 'vue'
import type { Ref } from 'vue'
import type { Document } from '#kestrel-admin/types/api'
import { sharedRecordList, type ListedRecord } from '../utils/record-lists'
import type { FieldOption } from '../utils/field-component'
import { apiErrorDisplay } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'
import { statusHint } from '../utils/workflow-status'
import { titleKeyOf } from '../utils/record-title'
import { apiErrorCode, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'

const MAX_LISTED = 2000
const SORT = '-updatedAt'

type Entry = { value: string; label: string; doc: ListedRecord }

export function useRecordOptions(
  collection: Ref<string>,
  ids: Ref<string[]>,
  locale: Ref<string>,
  labelField?: Ref<string | undefined>,
  exclude?: Ref<ReadonlySet<string>>,
) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { primary: primaryLocale } = useContentLocales()
  const { collections } = useCollections()
  const { lang, t } = useT()
  const loadedDocs = ref<Entry[]>([])
  const fetchedDocs = ref<Entry[]>([])
  const schema = computed(() => collections.value.find((c) => c.name === collection.value))
  function toOption({ value, label, doc }: Entry): FieldOption {
    const hint = schema.value ? statusHint(schema.value, doc, lang.value, t) : undefined
    return hint === undefined ? { value, label } : { value, label, hint }
  }
  const loaded = computed<FieldOption[]>(() => loadedDocs.value.map(toOption))
  const all = computed(() =>
    exclude === undefined || exclude.value.size === 0
      ? loaded.value
      : loaded.value.filter((o) => !exclude.value.has(o.value)),
  )
  const term = ref('')
  const options = computed(() =>
    term.value ? all.value.filter((o) => o.label.toLowerCase().includes(term.value)) : all.value,
  )
  const loading = ref(false)
  const error = ref(false)
  const errorText = ref<DisplayText | null>(null)
  const cache = computed(() => new Map([...loaded.value, ...fetchedDocs.value.map(toOption)].map((o) => [o.value, o])))

  const pending = ref<ReadonlySet<string>>(new Set())
  const notLoaded = ref<ReadonlySet<string>>(new Set())
  const absent = ref<ReadonlySet<string>>(new Set())

  function standIn(value: string): FieldOption {
    if (loading.value || pending.value.has(value)) return { value, label: t('combobox.loading'), placeholder: true }
    return {
      value,
      label: t(notLoaded.value.has(value) ? 'combobox.not_loaded' : 'combobox.not_found'),
      placeholder: true,
      ...(absent.value.has(value) ? { missing: true } : {}),
    }
  }

  const selected = computed<FieldOption[]>(() => ids.value.map((value) => cache.value.get(value) ?? standIn(value)))

  const labelKey = () => labelField?.value ?? titleKeyOf(schema.value?.fields ?? {}) ?? 'title'

  function rawLabel(doc: ListedRecord): string | null {
    const raw = titleText(doc[labelKey()])
    return raw.trim() ? raw : null
  }

  function labelOf(doc: ListedRecord, primary: Map<string, string>): string {
    const own = rawLabel(doc)
    if (own) return own
    const inherited = primary.get(doc.id)
    return inherited ? `${inherited} (${primaryLocale.value.toUpperCase()})` : t('common.untitled')
  }

  let run = 0
  let requested = new Set<string>()

  function slim(doc: ListedRecord, keep: string[] | null): ListedRecord {
    if (keep === null) return doc
    const kept: ListedRecord = { id: doc.id }
    for (const key of keep) kept[key] = doc[key]
    return kept
  }

  async function listPages(
    name: string,
    listLocale: string,
    keep: string[] | null,
    onFirstPage: (firstPage: ListedRecord[]) => void,
  ): Promise<ListedRecord[]> {
    let first = true
    const read = await readPages<ListedRecord>(api, {
      route: capabilities.verbRoute(name, 'listAll'),
      maxLimit: undefined,
      serverLimit: true,
      query: { locale: listLocale, sort: SORT },
      keep: (doc) => slim(doc, keep),
      most: MAX_LISTED,
      onBatch: (rows) => {
        if (first) onFirstPage([...rows])
        first = false
      },
    })
    return read?.rows ?? []
  }

  function recordList(name: string, listLocale: string) {
    const workflowField = schema.value?.workflow?.field
    const keep =
      schema.value === undefined
        ? null
        : [...new Set([labelKey(), ...(workflowField === undefined ? [] : [workflowField])])]
    const key = JSON.stringify([name, listLocale, keep])
    return sharedRecordList(key, (onFirstPage) => listPages(name, listLocale, keep, onFirstPage))
  }

  type Read = { doc: Document } | { missing: true } | { failed: true }

  async function readOne(name: string, id: string, readLocale: string): Promise<Read> {
    try {
      return {
        doc: await api<Document>(capabilities.verbRoute(name, 'readAny', { id }), { query: { locale: readLocale } }),
      }
    } catch (e) {
      return apiErrorStatus(e) === 404 || apiErrorCode(e) === 'NOT_FOUND' ? { missing: true } : { failed: true }
    }
  }

  async function backfill(name: string, current: number, onFirstPage: ReadonlySet<string> = new Set()) {
    if (!capabilities.hasVerb(name, 'readAny')) return
    const missing = ids.value.filter((id) => !cache.value.has(id) && !requested.has(id) && !onFirstPage.has(id))
    if (missing.length === 0) return
    for (const id of missing) requested.add(id)
    pending.value = new Set([...pending.value, ...missing])
    const failedIds: string[] = []
    const absentIds: string[] = []
    const entries = await Promise.all(
      missing.map(async (id): Promise<Entry | null> => {
        const read = await readOne(name, id, locale.value)
        if (!('doc' in read)) {
          ;('failed' in read ? failedIds : absentIds).push(id)
          return null
        }
        const { doc } = read
        let inherited = new Map<string, string>()
        if (rawLabel(doc) === null && locale.value !== primaryLocale.value) {
          const primaryRead = await readOne(name, id, primaryLocale.value)
          if ('doc' in primaryRead) inherited = new Map([[primaryRead.doc.id, rawLabel(primaryRead.doc) ?? '']])
        }
        return { value: doc.id, label: labelOf(doc, inherited), doc }
      }),
    )
    if (current !== run) return
    fetchedDocs.value = [...fetchedDocs.value, ...entries.filter((e): e is Entry => e !== null)]
    notLoaded.value = new Set([...notLoaded.value, ...failedIds])
    absent.value = new Set([...absent.value, ...absentIds])
    pending.value = new Set([...pending.value].filter((id) => !missing.includes(id)))
  }

  async function load(name: string) {
    const current = ++run
    loading.value = true
    error.value = false
    errorText.value = null
    requested = new Set()
    pending.value = new Set()
    notLoaded.value = new Set()
    absent.value = new Set()
    fetchedDocs.value = []
    let reads: Promise<void> | undefined
    const startReads = (firstPage: ListedRecord[]) => {
      if (current === run) reads ??= backfill(name, current, new Set(firstPage.map((doc) => doc.id)))
    }
    if (capabilities.hasVerb(name, 'listAll')) {
      try {
        const own = recordList(name, locale.value)
        void own.firstPage.then(startReads)
        const [docs, primaryDocs] = await Promise.all([
          own.records,
          locale.value === primaryLocale.value ? [] : recordList(name, primaryLocale.value).records,
        ])
        if (current !== run) return
        const primary = new Map(primaryDocs.map((doc) => [doc.id, rawLabel(doc) ?? '']))
        loadedDocs.value = docs.map((doc) => ({ value: doc.id, label: labelOf(doc, primary), doc }))
        term.value = ''
      } catch (e) {
        if (current === run) {
          loadedDocs.value = []
          error.value = true
          errorText.value = apiErrorDisplay(t, e, t('combobox.load_failed'))
        }
      }
    } else {
      loadedDocs.value = []
    }
    if (current !== run) return
    startReads([])
    loading.value = false
    await reads
  }

  watch(
    [collection, locale],
    () => {
      loadedDocs.value = []
      if (collection.value) void load(collection.value)
      else {
        run++
        loading.value = false
        error.value = false
        pending.value = new Set()
        notLoaded.value = new Set()
        absent.value = new Set()
        fetchedDocs.value = []
      }
    },
    { immediate: true },
  )

  watch(
    () => [...ids.value],
    () => {
      if (collection.value) void backfill(collection.value, run)
    },
  )

  function onSearch(value: string) {
    term.value = value.trim().toLowerCase()
  }

  function retry() {
    if (collection.value) void load(collection.value)
  }

  return { options, selected, loading, error, errorText, onSearch, retry }
}
