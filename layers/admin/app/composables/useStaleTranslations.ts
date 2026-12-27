import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { TranslationState } from '#kestrel-admin/types/api'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'

const CHUNK = 200

/** The ids among `ids` whose translation into `locale` is older than the primary language, asked for in the background where `quiet` holds. */
export function useStaleTranslations(
  collection: () => string,
  locale: () => string | undefined,
  ids: Ref<string[]>,
  quiet: () => boolean = () => false,
) {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const { primary } = useContentLocales()
  const staleIds = ref<Set<string>>(new Set())
  let seq = 0

  async function load(): Promise<void> {
    const mine = ++seq
    const target = locale()
    const name = collection()
    if (
      !target ||
      target === primary.value ||
      ids.value.length === 0 ||
      !capabilities.hasVerb(name, 'translationStates')
    ) {
      staleIds.value = new Set()
      return
    }
    const route = capabilities.verbRoute(name, 'translationStates')
    const found = new Set<string>()
    const background = quiet()
    try {
      for (let at = 0; at < ids.value.length; at += CHUNK) {
        const states = await api<TranslationState[]>(route, {
          query: { ids: ids.value.slice(at, at + CHUNK).join(',') },
          background,
        })
        if (mine !== seq) return
        for (const state of states) if (state.locales[target]?.stale === true) found.add(state.id)
      }
      staleIds.value = found
    } catch {
      if (mine === seq) staleIds.value = new Set()
    }
  }

  watch(
    [ids, locale],
    () => {
      void load()
    },
    { immediate: true },
  )

  return { staleIds, load }
}
