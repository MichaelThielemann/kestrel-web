import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, onMounted, ref } from 'vue'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import CollectionEditor from './CollectionEditor.vue'

vi.mock('./BlockFields.vue', () => ({
  default: defineComponent({
    setup() {
      const ready = ref(false)
      onMounted(() => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            ready.value = true
          }),
        )
      })
      return () => (ready.value ? h('input', { class: 'late-field' }) : h('div'))
    },
  }),
}))

const { schema } = vi.hoisted(() => {
  const lateHome: AdminSchema['collections'][number] = {
    name: 'lateHome',
    mode: 'single',
    translatable: false,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: true },
    editor: 'blocks',
    nav: true,
    placement: 'rail',
    fields: { body: { type: 'json', required: false, unique: false, localized: false, label: 'Body' } },
    fieldLayout: [],
    editorOwned: ['body'],
    capabilities: { getAny: { method: 'GET', path: '/admin/lateHome' }, set: { method: 'PUT', path: '/lateHome' } },
  }
  const datedHome: AdminSchema['collections'][number] = {
    ...lateHome,
    name: 'datedHome',
    fields: {
      day: {
        type: 'datetime',
        required: true,
        unique: false,
        localized: false,
        label: 'Day',
        options: { precision: 'date' },
      },
      title: { type: 'text', required: false, unique: false, localized: false, label: 'Title' },
      ...lateHome.fields,
    },
    fieldLayout: [
      { kind: 'row', fields: ['day'], tracks: [1] },
      { kind: 'row', fields: ['title'], tracks: [1] },
    ],
    capabilities: { getAny: { method: 'GET', path: '/admin/datedHome' }, set: { method: 'PUT', path: '/datedHome' } },
  }
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [lateHome, datedHome],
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
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

describe('adding a block', () => {
  it('puts the focus into the first field of the new block, also when its fields render late', async () => {
    const stored: Document = { id: 'single', body: [], createdAt: 0, updatedAt: 0 }
    unregisterAll.push(registerEndpoint('/api/admin/lateHome', { method: 'GET', handler: () => stored }))
    const wrapper = await mountSuspended(CollectionEditor, {
      props: { collection: 'lateHome', id: 'single', actions: false },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('.block-tree__add-btn').exists()).toBe(true))

    await wrapper.get('.block-tree__add-btn').trigger('click')
    await vi.waitFor(() => expect(document.body.querySelector('.block-picker-item__pick')).not.toBeNull())
    document.body.querySelector<HTMLButtonElement>('.block-picker-item__pick')?.click()

    await vi.waitFor(() => expect(document.activeElement?.classList.contains('late-field')).toBe(true), {
      timeout: 2000,
    })
    wrapper.unmount()
  })
})

describe('a refused save', () => {
  it('puts the focus into the first part of an empty required date', async () => {
    const stored: Document = { id: 'single', day: null, title: '', body: [], createdAt: 0, updatedAt: 0 }
    unregisterAll.push(registerEndpoint('/api/admin/datedHome', { method: 'GET', handler: () => stored }))
    const wrapper = await mountSuspended(CollectionEditor, {
      props: { collection: 'datedHome', id: 'single' },
      attachTo: document.body,
    })
    await vi.waitFor(() => expect(wrapper.find('[data-field-key="day"] [data-date-part]').exists()).toBe(true))

    await wrapper.get('[data-field-key="title"] input').setValue('Start')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() =>
      expect(wrapper.get('[data-field-key="day"] .ui-datepicker__field').attributes('aria-invalid')).toBe('true'),
    )
    await vi.waitFor(
      () => expect(document.activeElement).toBe(wrapper.get('[data-field-key="day"] [data-date-part]').element),
      { timeout: 2000 },
    )
    wrapper.unmount()
  })
})
