import type { ComputedRef, Ref } from 'vue'
import type { SettingsDocument } from '#kestrel-core/app/types/api'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'

export type SiteDescriptionStatus = 'loading' | 'ready' | 'failed'

export interface SiteDescription {
  text: ComputedRef<string>
  status: ComputedRef<SiteDescriptionStatus>
}

type Entry = { status: 'loading' } | { status: 'ready'; text: string } | { status: 'failed' }

export function siteDescriptionOf(doc: Pick<SettingsDocument, 'description'>): string {
  return typeof doc.description === 'string' ? doc.description.trim() : ''
}

/** Loads the site description of a locale once per mount; a failed load is reported and tried again on the next mount or locale change. */
export function useSiteDescription(locale: Ref<string>): SiteDescription {
  const api = useAdminApi()
  const capabilities = useCapabilities()
  const entries = ref<Record<string, Entry>>({})

  function set(key: string, entry: Entry): void {
    entries.value = { ...entries.value, [key]: entry }
  }

  async function load(key: string): Promise<void> {
    const current = entries.value[key]
    if (current && current.status !== 'failed') return
    set(key, { status: 'loading' })
    try {
      const doc = await api<SettingsDocument>(capabilities.verbRoute('settings', 'get'), { query: { locale: key } })
      set(key, { status: 'ready', text: siteDescriptionOf(doc) })
    } catch {
      set(key, { status: 'failed' })
    }
  }

  watch(
    locale,
    (key) => {
      void load(key)
    },
    { immediate: true },
  )

  return {
    text: computed(() => {
      const entry = entries.value[locale.value]
      return entry?.status === 'ready' ? entry.text : ''
    }),
    status: computed(() => entries.value[locale.value]?.status ?? 'loading'),
  }
}
