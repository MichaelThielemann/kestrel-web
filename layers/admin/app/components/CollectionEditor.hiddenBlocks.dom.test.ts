import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { interpolate } from '#kestrel-admin/composables/useT'
import { en } from '#kestrel-admin/i18n/en'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  const bodyField: SerializedField = { type: 'json', required: false, unique: false, localized: true, label: 'Body' }
  const single = (name: string, options: { hideable: boolean; set: boolean }): AdminSchema['collections'][number] => ({
    name,
    mode: 'single',
    translatable: true,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: true, publicReadsOmitHidden: true, ...(options.hideable ? { hideable: true } : {}) },
    editor: 'blocks',
    nav: true,
    placement: 'rail',
    fields: { title: titleField, body: bodyField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    editorOwned: ['body'],
    capabilities: {
      get: { method: 'GET', path: `/${name}` },
      getAny: { method: 'GET', path: `/admin/${name}` },
      ...(options.set ? { set: { method: 'PUT', path: `/${name}` } } : {}),
    },
  })
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [
      single('hideHome', { hideable: true, set: true }),
      single('fixedHome', { hideable: false, set: true }),
      single('readHome', { hideable: true, set: false }),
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

beforeEach(() => {
  window.matchMedia = (media: string) => ({
    matches: false, media, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false,
  })
})

const unregisterAll: (() => void)[] = []
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

function stored(): Document {
  return { id: 'single', title: 'Start', body: [{ id: 'b1', type: 'hero', props: { heading: 'Willkommen' } }], createdAt: 0, updatedAt: 0, _translations: { de: true } }
}

async function mountSingle(collection: string) {
  const saved: Record<string, unknown>[] = []
  unregisterAll.push(
    registerEndpoint(`/api/admin/${collection}`, { method: 'GET', handler: () => stored() }),
    registerEndpoint(`/api/${collection}`, {
      method: 'PUT',
      handler: async (event) => {
        const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
        saved.push(body)
        return { ...stored(), ...body }
      },
    }),
  )
  const wrapper = await mountSuspended(CollectionEditor, { props: { collection, id: 'single', actions: false }, attachTo: document.body })
  await vi.waitFor(() => expect(wrapper.find('[data-block-id="b1"] .block-tree__node-label').exists()).toBe(true))
  await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
  return { wrapper, saved }
}

describe('hiding a block in the editor', () => {
  it('hides the selected block with the switch, marks it in the tree, announces it and saves the flag', async () => {
    const { wrapper, saved } = await mountSingle('hideHome')
    const toggle = wrapper.get('.editor3__fields [role="switch"]')
    expect(toggle.attributes('aria-checked')).toBe('true')

    await toggle.trigger('click')

    expect(wrapper.get('.editor3__fields [role="switch"]').attributes('aria-checked')).toBe('false')
    expect(wrapper.get('[data-block-id="b1"] .block-tree__hidden-icon').attributes('aria-label')).toBe(en['blocks.hiddenMarker'])
    expect(wrapper.get('.editor3__live').text()).toBe(interpolate(en['blocks.hiddenAnnounce'], { name: 'Hero – Willkommen' }))

    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]?.body).toEqual([{ id: 'b1', type: 'hero', props: { heading: 'Willkommen' }, hidden: true }])
    wrapper.unmount()
  })

  it('shows the block again, announces it and drops the key', async () => {
    const { wrapper } = await mountSingle('hideHome')
    await wrapper.get('.editor3__fields [role="switch"]').trigger('click')
    await wrapper.get('.editor3__fields [role="switch"]').trigger('click')

    expect(wrapper.get('.editor3__live').text()).toBe(interpolate(en['blocks.shownAnnounce'], { name: 'Hero – Willkommen' }))
    expect(wrapper.find('[data-block-id="b1"] .block-tree__hidden-icon').exists()).toBe(false)
    wrapper.unmount()
  })

  it('offers no switch where the collection cannot hide blocks', async () => {
    const { wrapper } = await mountSingle('fixedHome')
    expect(wrapper.find('.editor3__fields [role="switch"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows the switch disabled to a role that cannot change the content', async () => {
    const { wrapper } = await mountSingle('readHome')
    expect(wrapper.get('.editor3__fields [role="switch"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('.editor3__tree .block-tree__actions').exists()).toBe(false)
    wrapper.unmount()
  })
})
