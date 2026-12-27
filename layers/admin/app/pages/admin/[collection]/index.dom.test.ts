import { computed } from 'vue'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { useNuxtApp } from '#app'
import type { AdminSchema, ListPage } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import CollectionPage from './index.vue'

const { schema } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [
      {
        name: 'widgets',
        label: { plural: 'Widgets', singular: 'Widget' },
        mode: 'multi',
        translatable: false,
        routed: false,
        published: false,
        hasSlug: false,
        seo: false,
        status: false,
        layoutField: false,
        blocks: { enabled: false },
        editor: 'fields',
        nav: true,
        placement: 'rail',
        fields: { title: { type: 'text', required: true, unique: false, localized: false, label: 'Title' } },
        fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
        capabilities: { listAll: { method: 'GET', path: '/admin/widgets' } },
      },
    ],
    features: [],
    capabilities: {},
  }
  return { schema }
})

mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
mockNuxtImport('useRoute', () => () => ({
  params: { collection: 'widgets' },
  query: {},
  path: '/admin/widgets',
  fullPath: '/admin/widgets',
}))

beforeEach(() => {
  window.matchMedia = (media: string): MediaQueryList => ({
    matches: false,
    media,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })
})

function heldRows() {
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  onTestFinished(
    registerEndpoint('/api/admin/widgets', {
      method: 'GET',
      handler: async (): Promise<ListPage<unknown>> => {
        await gate
        return { items: [{ id: 'a', title: 'Ada', updatedAt: 0 }], total: 1 }
      },
    }),
  )
  return () => release()
}

describe('the page of a collection', () => {
  it('shows its title and a loading line while the entries of a directly opened list are on their way', async () => {
    const app = useNuxtApp()
    const before = app.isHydrating
    app.isHydrating = true
    onTestFinished(() => {
      app.isHydrating = before
    })
    const release = heldRows()
    onTestFinished(release)

    const wrapper = await mountSuspended(CollectionPage)
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('h1').text()).toBe('Widgets')
    expect(wrapper.get('.ui-loading-text').text()).toBe(en['common.loading'])
    expect(wrapper.find('table').exists()).toBe(false)

    release()
    await vi.waitFor(() => expect(wrapper.find('table').exists()).toBe(true))
    expect(wrapper.get('table').text()).toContain('Ada')
    expect(wrapper.find('.ui-loading-text').exists()).toBe(false)
  }, 10_000)

  it('waits for the entries when another page is still on screen', async () => {
    const release = heldRows()
    let shown = false
    const mounting = mountSuspended(CollectionPage).then((wrapper) => {
      shown = true
      return wrapper
    })
    await new Promise((resolve) => {
      setTimeout(resolve, 50)
    })
    expect(shown).toBe(false)

    release()
    const wrapper = await mounting
    onTestFinished(() => wrapper.unmount())
    expect(wrapper.get('table').text()).toContain('Ada')
  })
})
