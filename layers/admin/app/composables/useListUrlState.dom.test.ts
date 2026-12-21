import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { computed, defineComponent, h } from 'vue'
import type { AdminSchema } from '#kestrel-admin/types/api'
import { useListUrlState } from './useListUrlState'

let maximum: number | undefined = 100

function pagesCollection(): AdminSchema['collections'][number] {
  return {
    name: 'pages',
    mode: 'multi',
    translatable: false,
    routed: true,
    published: true,
    hasSlug: true,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: false },
    editor: 'fields',
    nav: true,
    placement: 'rail',
    fields: {},
    capabilities: { list: { method: 'GET', path: '/pages', ...(maximum === undefined ? {} : { maxLimit: maximum }) } },
  }
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed<AdminSchema>(() => ({
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [pagesCollection()],
    features: [],
    capabilities: {},
  })),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))


async function mountList(schemaMax: number | undefined, route: string) {
  maximum = schemaMax
  const state: { perPage?: number } = {}
  const Probe = defineComponent({
    setup() {
      const list = useListUrlState(pagesCollection())
      state.perPage = list.perPage.value
      return () => h('div')
    },
  })
  await mountSuspended(Probe, { route })
  return state
}

describe('a stored page size above the served maximum', () => {
  it('is replaced in the URL and the cookie by the clamped value', async () => {
    const router = useRouter()
    useCookie('kestrel-list-per-page').value = '500'
    await mountList(100, '/?perPage=500')
    await expect.poll(() => router.currentRoute.value.query.perPage).toBe('100')
    expect(Number(useCookie('kestrel-list-per-page').value)).toBe(100)
  })

  it('leaves a size within the maximum alone', async () => {
    const router = useRouter()
    useCookie('kestrel-list-per-page').value = '50'
    await mountList(100, '/?perPage=50')
    expect(router.currentRoute.value.query.perPage).toBe('50')
    expect(Number(useCookie('kestrel-list-per-page').value)).toBe(50)
  })
})
