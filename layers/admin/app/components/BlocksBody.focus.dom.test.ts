import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, onMounted, ref } from 'vue'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import CollectionEditor from './CollectionEditor.vue'

vi.mock('./BlockFields.vue', () => ({
  default: defineComponent({
    setup() {
      const ready = ref(false)
      onMounted(() => { requestAnimationFrame(() => requestAnimationFrame(() => { ready.value = true })) })
      return () => (ready.value ? h('input', { class: 'late-field' }) : h('div'))
    },
  }),
}))

const { schema } = vi.hoisted(() => {
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [{
      name: 'lateHome', mode: 'single', translatable: false, routed: false, published: false, hasSlug: false, seo: false, status: false, layoutField: false,
      blocks: { enabled: true, publicReadsOmitHidden: true }, editor: 'blocks', nav: true, placement: 'rail',
      fields: { body: { type: 'json', required: false, unique: false, localized: false, label: 'Body' } },
      fieldLayout: [], editorOwned: ['body'],
      capabilities: { getAny: { method: 'GET', path: '/admin/lateHome' }, set: { method: 'PUT', path: '/lateHome' } },
    }],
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

const unregisterAll: (() => void)[] = []
afterEach(() => { unregisterAll.splice(0).forEach((unregister) => unregister()) })

describe('adding a block', () => {
  it('puts the focus into the first field of the new block, also when its fields render late', async () => {
    const stored: Document = { id: 'single', body: [], createdAt: 0, updatedAt: 0 }
    unregisterAll.push(registerEndpoint('/api/admin/lateHome', { method: 'GET', handler: () => stored }))
    const wrapper = await mountSuspended(CollectionEditor, { props: { collection: 'lateHome', id: 'single', actions: false }, attachTo: document.body })
    await vi.waitFor(() => expect(wrapper.find('.block-tree__add-btn').exists()).toBe(true))

    await wrapper.get('.block-tree__add-btn').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('.block-picker-item__pick')).not.toBeNull())
    document.body.querySelector<HTMLButtonElement>('.block-picker-item__pick')?.click()

    await vi.waitFor(() => expect(document.activeElement?.classList.contains('late-field')).toBe(true), { timeout: 2000 })
    wrapper.unmount()
  })
})
