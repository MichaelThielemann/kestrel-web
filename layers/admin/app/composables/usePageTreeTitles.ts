import { onUnmounted, ref, watch } from 'vue'
import type { ActionDeps } from '../actions/types'
import { readPages } from '../utils/list-reader'
import { boundaryCast } from '#kestrel/cast'

/**
 * What the page tree reads from the collection's `listAll` in one scan: each page's own `title` in a locale other than
 * the primary one, whether it is translated into the locale, whether it has a working copy, and each page's workflow
 * status under `statusField`, so the tree names a state with the list's word. `loaded` is true once titles were read for a non-primary locale. Without
 * `listAll`, or when the read failed, the maps stay empty and `loaded` stays false. A `load` in the background keeps what is there until its answer.
 */
export function usePageTreeTitles(
  deps: Pick<ActionDeps, 'api' | 'capabilities'>,
  collection: string,
  locale: () => string,
  primary: () => string,
  statusField: () => string | undefined = () => undefined,
) {
  const titles = ref<Record<string, string>>({})
  const translations = ref<Record<string, boolean>>({})
  const statuses = ref<Record<string, string>>({})
  const copies = ref<ReadonlySet<string>>(new Set())
  const loaded = ref(false)
  let request = 0
  let reading: AbortController | null = null

  async function load(current: string, background = false): Promise<void> {
    const mine = ++request
    reading?.abort()
    const signal = (reading = new AbortController()).signal
    if (!background) {
      titles.value = {}
      translations.value = {}
      statuses.value = {}
      copies.value = new Set()
      loaded.value = false
    }
    const wantTitles = current !== primary()
    const field = statusField()
    if ((!wantTitles && field === undefined) || !deps.capabilities.hasVerb(collection, 'listAll')) return
    const nextTitles: Record<string, string> = {}
    const nextTranslations: Record<string, boolean> = {}
    const nextStatuses: Record<string, string> = {}
    const nextCopies = new Set<string>()
    try {
      const read = await readPages<Record<string, unknown>>(deps.api, {
        route: deps.capabilities.verbRoute(collection, 'listAll'),
        maxLimit: deps.capabilities.verbMaxLimit(collection, 'listAll'),
        query: { locale: current },
        background,
        signal,
      })
      if (read === null || mine !== request) return
      for (const item of read.rows) {
        const id = String(item.id)
        if (wantTitles && typeof item.title === 'string' && item.title !== '') nextTitles[id] = item.title
        const translated = boundaryCast<Record<string, boolean> | undefined>(item._translations, 'json')?.[current]
        if (translated !== undefined) nextTranslations[id] = translated
        const status = field === undefined ? undefined : item[field]
        if (typeof status === 'string') nextStatuses[id] = status
        if (item._workingCopy === true) nextCopies.add(id)
      }
    } catch {
      return
    }
    titles.value = nextTitles
    translations.value = nextTranslations
    statuses.value = nextStatuses
    copies.value = nextCopies
    loaded.value = wantTitles
  }

  const stop = watch(
    locale,
    (current) => {
      void load(current)
    },
    { immediate: true },
  )
  onUnmounted(() => {
    stop()
    request++
    reading?.abort()
  })

  return { titles, translations, statuses, copies, loaded, load: (background = false) => load(locale(), background) }
}
