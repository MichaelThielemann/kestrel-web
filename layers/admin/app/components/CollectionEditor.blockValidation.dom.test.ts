import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { readBody } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { useToast } from '#kestrel-admin/composables/useToast'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = {
    type: 'text',
    required: true,
    unique: false,
    localized: true,
    label: 'Title',
    options: { minLength: 3 },
  }
  const bodyField: SerializedField = { type: 'json', required: false, unique: false, localized: true, label: 'Body' }
  const home: AdminSchema['collections'][number] = {
    name: 'blockHome',
    mode: 'single',
    translatable: true,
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
    fields: { title: titleField, body: bodyField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    editorOwned: ['body'],
    capabilities: {
      get: { method: 'GET', path: '/blockHome' },
      getAny: { method: 'GET', path: '/admin/blockHome' },
      set: { method: 'PUT', path: '/blockHome' },
    },
  }
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [home],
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
    matches: false,
    media,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
})

const unregisterAll: (() => void)[] = []
afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  document.body.innerHTML = ''
})

const body = [
  { id: 'b1', type: 'hero', props: { heading: 'Willkommen' } },
  { id: 'b2', type: 'hero', props: { heading: 'Zweiter' } },
]

async function mountHome() {
  const saved: Record<string, unknown>[] = []
  unregisterAll.push(
    registerEndpoint('/api/admin/blockHome', {
      method: 'GET',
      handler: (): Document => ({
        id: 'single',
        title: 'Start',
        body,
        createdAt: 0,
        updatedAt: 0,
        _translations: { de: true },
      }),
    }),
    registerEndpoint('/api/blockHome', {
      method: 'PUT',
      handler: async (event) => {
        saved.push(boundaryCast<Record<string, unknown>>(await readBody(event), 'json'))
        return { id: 'single', title: 'Start', body, createdAt: 0, updatedAt: 1, ...saved.at(-1) }
      },
    }),
  )
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection: 'blockHome', id: 'single' },
    attachTo: document.body,
  })
  await vi.waitFor(() => expect(wrapper.find('[data-block-id="b2"] .block-tree__node-label').exists()).toBe(true))
  return { wrapper, saved }
}

describe('a block with an empty required field', () => {
  it('is refused before saving, marked in the tree, and the field takes the focus', async () => {
    const { wrapper, saved } = await mountHome()
    const toast = useToast()
    const errorsBefore = toast.items.filter((item) => item.type === 'error').length
    await wrapper.get('[data-block-id="b2"] .block-tree__node-label').trigger('click')
    await wrapper.get('.editor3__fields input').setValue('')
    await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')

    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() =>
      expect(wrapper.find('.editor__error .ui-message-lines__message').text()).toBe(
        'Not saved. Required field is empty:',
      ),
    )
    expect(wrapper.findAll('.editor__error li').map((line) => line.text())).toEqual(['Hero (position 2) › Heading'])
    expect(saved).toHaveLength(0)
    expect(wrapper.get('[data-block-id="b2"]').classes()).toContain('block-tree__node--error')
    expect(wrapper.get('[data-block-id="b1"]').classes()).not.toContain('block-tree__node--error')
    await vi.waitFor(() => expect(wrapper.get('.editor3__fields input').attributes('aria-invalid')).toBe('true'))
    const field = wrapper.get('.editor3__fields input')
    await vi.waitFor(() => expect(document.activeElement).toBe(field.element))
    expect(toast.items.filter((item) => item.type === 'error')).toHaveLength(errorsBefore)
    wrapper.unmount()
  })

  it('leads there from the named place and offers no jump button beside it', async () => {
    const { wrapper } = await mountHome()
    await wrapper.get('[data-block-id="b2"] .block-tree__node-label').trigger('click')
    await wrapper.get('.editor3__fields input').setValue('')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(wrapper.find('.editor__error-text').exists()).toBe(true))
    await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
    expect(wrapper.find('.editor__error-action').exists()).toBe(false)

    await wrapper.get('.editor__error li a').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[data-block-id="b2"]').classes()).toContain('block-tree__node--selected'),
    )
    wrapper.unmount()
  })

  it('takes the focus to the first place the notice lists, a page field before a block', async () => {
    const { wrapper } = await mountHome()
    await wrapper.get('[data-block-id="b2"] .block-tree__node-label').trigger('click')
    await wrapper.get('.editor3__fields input').setValue('')
    await wrapper.get('.block-tree__root').trigger('click')
    await wrapper.get('[data-field-key="title"] input').setValue('ab')
    await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() =>
      expect(wrapper.findAll('.editor__error a.ui-place-link').map((place) => place.text())).toEqual([
        'Title',
        'Hero (position 2) › Heading',
      ]),
    )
    await vi.waitFor(() =>
      expect(document.activeElement?.closest('[data-field-key]')?.getAttribute('data-field-key')).toBe('title'),
    )
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(document.activeElement?.closest('[data-field-key]')?.getAttribute('data-field-key')).toBe('title')
    expect(wrapper.find('[data-place-mark]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('leads to the block from the notice where a page field is refused too', async () => {
    const { wrapper } = await mountHome()
    await wrapper.get('[data-block-id="b2"] .block-tree__node-label').trigger('click')
    await wrapper.get('.editor3__fields input').setValue('')
    await wrapper.get('.block-tree__root').trigger('click')
    await wrapper.get('[data-field-key="title"] input').setValue('ab')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(wrapper.find('.editor__error-text').exists()).toBe(true))
    const places = wrapper.findAll('.editor__error a.ui-place-link')
    expect(places.map((place) => place.text())).toEqual(['Title', 'Hero (position 2) › Heading'])
    expect(wrapper.get('.editor__error').classes()).toContain('ui-alert--warning')

    await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
    expect(wrapper.find('.editor__error-action').exists()).toBe(false)
    await places[1]?.trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[data-block-id="b2"]').classes()).toContain('block-tree__node--selected'),
    )
    wrapper.unmount()
  })

  it('saves once the field is filled again', async () => {
    const { wrapper, saved } = await mountHome()
    await wrapper.get('[data-block-id="b2"] .block-tree__node-label').trigger('click')
    await wrapper.get('.editor3__fields input').setValue('')
    await wrapper.get('form').trigger('submit')
    await vi.waitFor(() => expect(wrapper.get('[data-block-id="b2"]').classes()).toContain('block-tree__node--error'))

    await wrapper.get('.editor3__fields input').setValue('Wieder da')
    expect(wrapper.get('[data-block-id="b2"]').classes()).not.toContain('block-tree__node--error')
    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0]?.body).toEqual([body[0], { id: 'b2', type: 'hero', props: { heading: 'Wieder da' } }])
    wrapper.unmount()
  })
})
