import { mountSuspended } from '@nuxt/test-utils/runtime'
import { defineComponent, h } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import fixture from '../utils/__fixtures__/search-de.json'
import { useSiteSearch } from './useSiteSearch'

const TERM = 'Sperrmüll'

const stored = (storage: Storage): string =>
  Array.from(
    { length: storage.length },
    (_, index) => `${storage.key(index)}=${storage.getItem(storage.key(index)!)}`,
  ).join('\n')

describe('useSiteSearch and Nuxt’s reload after a deploy', () => {
  it('leaves the term and the shown hits in no storage when the app reloads itself with its state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(fixture)))),
    )
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let search: ReturnType<typeof useSiteSearch> | undefined
    await mountSuspended(
      defineComponent({
        setup() {
          search = useSiteSearch({ debounceMs: 0, limit: 1, locale: 'de' })
          return () => h('div')
        },
      }),
    )
    search!.query.value = TERM
    await vi.waitFor(() => expect(search!.total.value).toBeGreaterThan(0))
    search!.showMore()

    await useNuxtApp().callHook('app:manifest:update', undefined)
    await useRouter()
      .push('/nach-dem-update')
      .catch(() => undefined)
    await vi.waitFor(() => expect(sessionStorage.getItem('nuxt:reload:state')).not.toBeNull())

    const everything = `${stored(sessionStorage)}\n${stored(localStorage)}\n${document.cookie}`
    expect(everything).not.toContain(TERM)
    expect(JSON.stringify(useNuxtApp().payload)).not.toContain(TERM)
    vi.unstubAllGlobals()
  })
})
