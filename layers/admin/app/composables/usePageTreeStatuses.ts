import { onUnmounted, ref, watch } from 'vue'
import type { ListPage } from '#kestrel-admin/types/api'
import type { ActionDeps } from '../actions/types'

const PAGE = 100

/** Each page's workflow status in a locale, read from the collection's `listAll` like the list does, so the tree names a state with the list's word. `statuses` stays empty without `listAll`, without a workflow field and when the read failed. */
export function usePageTreeStatuses(deps: Pick<ActionDeps, 'api' | 'capabilities'>, collection: string, field: () => string | undefined, locale: () => string) {
  const statuses = ref<Record<string, string>>({})
  let request = 0

  async function load(): Promise<void> {
    const mine = ++request
    const key = field()
    if (key === undefined || !deps.capabilities.hasVerb(collection, 'listAll')) {
      statuses.value = {}
      return
    }
    const out: Record<string, string> = {}
    try {
      for (let offset = 0; ; offset += PAGE) {
        const page = await deps.api<ListPage<Record<string, unknown>>>(deps.capabilities.verbRoute(collection, 'listAll'), { query: { locale: locale(), limit: PAGE, offset } })
        if (mine !== request) return
        for (const item of page.items) if (typeof item[key] === 'string') out[String(item.id)] = String(item[key])
        if (page.items.length < PAGE || offset + PAGE >= page.total) break
      }
    } catch {
      if (mine === request) statuses.value = {}
      return
    }
    statuses.value = out
  }

  const stop = watch(locale, () => { void load() }, { immediate: true })
  onUnmounted(() => {
    stop()
    request++
  })

  return { statuses, load }
}
