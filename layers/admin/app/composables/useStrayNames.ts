import { computed, shallowRef, watch } from 'vue'
import type { ListPage } from '#kestrel-admin/types/api'
import { humanizeFieldName } from '../utils/humanize'
import { inBlocks } from '../utils/in-blocks'
import { excerptOf } from '../utils/block-tree'
import { listedEntry } from '../utils/listed-entry'
import { resolveLocalized } from '../utils/localized'
import { titleKeyOf, titleOf } from '../utils/record-title'
import { useMediaNames } from './useMediaNames'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'

const BLOCK_SIZE = 100

interface Entry {
  collection: string
  name: string | undefined
  title: string | undefined
}

/**
 * What a person calls the files and entries behind stored ids that no field says anything about. Files are asked from
 * the media list first; an id that is no file is looked for in every collection of entries the caller may list, with one
 * request per collection and block of ids. `nameOf` answers a file name, `<kind>: <title>` of an entry, or that nothing
 * was found, which it claims only once the files and every collection were read; undefined before that and where
 * something could not be read. A long title is shortened. `copyNameOf` answers the file name or the whole title,
 * undefined for an entry without one.
 */
export function useStrayNames(ids: () => readonly string[]) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { collections } = useCollections()
  const { primary } = useContentLocales()
  const { t, lang } = useT()
  const { names: fileNames, stateOf } = useMediaNames(ids)
  const entries = shallowRef<ReadonlyMap<string, Entry>>(new Map())
  const absent = shallowRef<ReadonlySet<string>>(new Set())
  const asked = new Set<string>()

  const listed = computed(() => collections.value.filter(({ mode }) => mode === 'multi'))
  const wanted = computed(() =>
    [...new Set(ids())].filter((id) => ['missing', 'unavailable'].includes(stateOf(id))).sort(),
  )

  async function readCollection(
    name: string,
    fields: Record<string, { type: string }>,
    sought: readonly string[],
  ): Promise<boolean> {
    const titleKey = titleKeyOf(fields)
    const size = Math.min(BLOCK_SIZE, capabilities.verbMaxLimit(name, 'listAll') ?? BLOCK_SIZE)
    let filtered = true
    try {
      for (const block of inBlocks(sought, size)) {
        const page = await api<ListPage<Record<string, unknown>>>(capabilities.verbRoute(name, 'listAll'), {
          query: { 'id[in]': block.join(','), limit: block.length, locale: primary.value },
        })
        const found = new Map(entries.value)
        for (const row of page.items) {
          const id = String(row.id)
          if (block.includes(id))
            found.set(id, {
              collection: name,
              name: listedEntry(row, { titleKey, stateField: undefined, otherName: undefined }).name,
              title: titleKey === 'slug' ? undefined : titleOf(titleKey, row) || undefined,
            })
          else filtered = false
        }
        entries.value = found
        filtered &&= page.total <= page.items.length
      }
    } catch {
      return false
    }
    return filtered
  }

  async function lookUp(sought: readonly string[]): Promise<void> {
    const readable = listed.value.filter(({ name }) => capabilities.hasVerb(name, 'listAll'))
    const complete = readable.length === listed.value.length
    const answered = await Promise.all(readable.map(({ name, fields }) => readCollection(name, fields, sought)))
    if (complete && answered.every(Boolean))
      absent.value = new Set([...absent.value, ...sought.filter((id) => !entries.value.has(id))])
  }

  watch(
    () => `${listed.value.length}/${wanted.value.join(',')}`,
    () => {
      const sought = wanted.value.filter((id) => !asked.has(id))
      if (sought.length === 0 || listed.value.length === 0) return
      for (const id of sought) asked.add(id)
      void lookUp(sought)
    },
    { immediate: true },
  )

  function nameOf(id: string): string | undefined {
    const file = fileNames.value.get(id)
    if (file !== undefined) return file
    const entry = entries.value.get(id)
    if (entry === undefined)
      return absent.value.has(id) && stateOf(id) === 'missing' ? t('stray.referenceMissing') : undefined
    const kind =
      resolveLocalized(listed.value.find(({ name }) => name === entry.collection)?.label?.singular, lang.value) ??
      humanizeFieldName(entry.collection)
    return t('stray.entry', { kind, title: entry.name === undefined ? t('common.untitled') : excerptOf(entry.name) })
  }

  const copyNameOf = (id: string): string | undefined => fileNames.value.get(id) ?? entries.value.get(id)?.title

  return { nameOf, copyNameOf }
}
