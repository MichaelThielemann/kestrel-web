import { ref, computed, watch } from 'vue'
import type { Ref } from 'vue'
import type { Document, ListPage } from '#kestrel-admin/types/api'
import type { FieldOption } from '../utils/field-component'
import { statusHint } from '../utils/workflow-status'

const MAX_LISTED = 2000
const SORT = '-updatedAt'

type Entry = { value: string; label: string; doc: Document }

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
    const hint = schema.value ? statusHint(schema.value, doc, lang.value) : undefined
    return hint === undefined ? { value, label } : { value, label, hint }
  }
  const loaded = computed<FieldOption[]>(() => loadedDocs.value.map(toOption))
  const all = computed(() => (exclude === undefined || exclude.value.size === 0 ? loaded.value : loaded.value.filter((o) => !exclude.value.has(o.value))))
  const term = ref('')
  const options = computed(() => (term.value ? all.value.filter((o) => o.label.toLowerCase().includes(term.value)) : all.value))
  const loading = ref(false)
  const error = ref(false)
  const cache = computed(() => new Map([...loaded.value, ...fetchedDocs.value.map(toOption)].map((o) => [o.value, o])))

  const pending = ref<ReadonlySet<string>>(new Set())

  const selected = computed<FieldOption[]>(() => ids.value.map((value) => cache.value.get(value) ?? {
    value,
    label: loading.value || pending.value.has(value) ? t('combobox.loading') : t('combobox.not_found'),
  }))

  function rawLabel(doc: Document): string | null {
    const raw = doc[labelField?.value ?? 'title']
    return typeof raw === 'string' && raw.trim() ? raw : null
  }

  function labelOf(doc: Document, primary: Map<string, string>): string {
    const own = rawLabel(doc)
    if (own) return own
    const inherited = primary.get(doc.id)
    return inherited ? `${inherited} (${primaryLocale.value.toUpperCase()})` : doc.id
  }

  let run = 0
  let requested = new Set<string>()

  async function listPages(name: string, listLocale: string, current: number): Promise<Document[] | null> {
    const docs = new Map<string, Document>()
    for (let offset = 0; docs.size < MAX_LISTED;) {
      const page = await api<ListPage<Document>>(capabilities.verbRoute(name, 'listAll'), { query: { locale: listLocale, sort: SORT, offset } })
      if (current !== run) return null
      for (const doc of page.items) docs.set(doc.id, doc)
      offset += page.items.length
      if (page.items.length === 0 || offset >= page.total) break
    }
    return [...docs.values()].slice(0, MAX_LISTED)
  }

  async function readOne(name: string, id: string, readLocale: string): Promise<Document | null> {
    try {
      return await api<Document>(capabilities.verbRoute(name, 'readAny', { id }), { query: { locale: readLocale } })
    } catch {
      return null
    }
  }

  async function backfill(name: string, current: number) {
    if (!capabilities.hasVerb(name, 'readAny')) return
    const missing = ids.value.filter((id) => !cache.value.has(id) && !requested.has(id))
    if (missing.length === 0) return
    for (const id of missing) requested.add(id)
    pending.value = new Set([...pending.value, ...missing])
    const entries = await Promise.all(missing.map(async (id): Promise<Entry | null> => {
      const doc = await readOne(name, id, locale.value)
      if (doc === null) return null
      let inherited = new Map<string, string>()
      if (rawLabel(doc) === null && locale.value !== primaryLocale.value) {
        const primaryDoc = await readOne(name, id, primaryLocale.value)
        if (primaryDoc !== null) inherited = new Map([[primaryDoc.id, rawLabel(primaryDoc) ?? '']])
      }
      return { value: doc.id, label: labelOf(doc, inherited), doc }
    }))
    if (current !== run) return
    fetchedDocs.value = [...fetchedDocs.value, ...entries.filter((e): e is Entry => e !== null)]
    pending.value = new Set([...pending.value].filter((id) => !missing.includes(id)))
  }

  async function load(name: string) {
    const current = ++run
    loading.value = true
    error.value = false
    requested = new Set()
    pending.value = new Set()
    fetchedDocs.value = []
    const reads = backfill(name, current)
    if (capabilities.hasVerb(name, 'listAll')) {
      try {
        const [docs, primaryDocs] = await Promise.all([
          listPages(name, locale.value, current),
          locale.value === primaryLocale.value ? [] : listPages(name, primaryLocale.value, current),
        ])
        if (current !== run || docs === null || primaryDocs === null) return
        const primary = new Map(primaryDocs.map((doc) => [doc.id, rawLabel(doc) ?? '']))
        loadedDocs.value = docs.map((doc) => ({ value: doc.id, label: labelOf(doc, primary), doc }))
        term.value = ''
      } catch {
        if (current === run) {
          loadedDocs.value = []
          error.value = true
        }
      }
    } else {
      loadedDocs.value = []
    }
    if (current !== run) return
    loading.value = false
    await reads
  }

  watch([collection, locale], () => {
    loadedDocs.value = []
    if (collection.value) void load(collection.value)
    else {
      run++
      loading.value = false
      error.value = false
      pending.value = new Set()
      fetchedDocs.value = []
    }
  }, { immediate: true })

  watch(() => [...ids.value], () => {
    if (collection.value) void backfill(collection.value, run)
  })

  function onSearch(value: string) {
    term.value = value.trim().toLowerCase()
  }

  return { options, selected, loading, error, onSearch }
}
