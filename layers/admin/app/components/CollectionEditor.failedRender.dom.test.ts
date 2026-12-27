import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const title: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  const body: SerializedField = { type: 'json', required: false, unique: false, localized: true, label: 'Body' }
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [
      {
        name: 'failedPages',
        mode: 'multi',
        translatable: true,
        routed: true,
        published: true,
        hasSlug: false,
        seo: false,
        status: false,
        layoutField: false,
        blocks: { enabled: true, hideable: true },
        editor: 'blocks',
        nav: true,
        placement: 'rail',
        fields: { title, body },
        fieldLayout: [],
        editorOwned: ['body'],
        capabilities: {
          readAny: { method: 'GET', path: '/admin/failedPages/:id' },
          update: { method: 'PATCH', path: '/failedPages/:id' },
          publishStatus: { method: 'GET', path: '/admin/publish-status/failedPages/:id' },
          rerender: { method: 'POST', path: '/admin/rerender/failedPages/:id' },
        },
      },
    ],
    features: ['delivery'],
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

const stored: Document = {
  id: 'p1',
  title: 'Start',
  body: [
    { id: 'b1', type: 'hero', props: { heading: 'Hello' } },
    { id: 'b2', type: 'hero', props: { heading: 'There' } },
  ],
  createdAt: 0,
  updatedAt: 5,
  _translations: { en: true },
}

async function editorOf(problems: string) {
  const state = { reason: problems as string | null, rendered: [] as string[] }
  const status = () => [
    {
      locale: 'en',
      path: '/start',
      state: 'live',
      error: null,
      publishedAt: 1,
      updatedAt: 6,
      sourceUpdatedAt: 5,
      stale: state.reason !== null,
      staleSince: null,
      staleFailed: state.reason !== null,
      staleError: state.reason,
      withheld: null,
    },
  ]
  unregisterAll.push(
    registerEndpoint('/api/admin/failedPages/p1', { method: 'GET', handler: () => stored }),
    registerEndpoint('/api/admin/publish-status/failedPages/p1', { method: 'GET', handler: status }),
    registerEndpoint('/api/admin/rerender/failedPages/p1', {
      method: 'POST',
      handler: () => {
        state.rendered.push('p1')
        state.reason = null
        return stored
      },
    }),
  )
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection: 'failedPages', id: 'p1', actions: false },
    attachTo: document.body,
  })
  await vi.waitFor(() => expect(wrapper.find('[data-block-id="b1"] .block-tree__node-label').exists()).toBe(true))
  await wrapper.get('[data-block-id="b1"] .block-tree__node-label').trigger('click')
  await vi.waitFor(() => expect(wrapper.find('.editor3__kept').exists()).toBe(true))
  return { wrapper, state }
}

describe('the fields of a block the last render of the page failed on', () => {
  it('offer to render the page again for a data source that did not answer, and drop the mark once it went through', async () => {
    const { wrapper, state } = await editorOf(
      '/start: Block "hero" (position 1, id b1) could not read its data source: ECONNREFUSED',
    )
    const alert = wrapper.get('.editor3__kept')
    expect(alert.text()).toContain(en['editorStatus.failure.source'])
    expect(alert.get('button').text()).toBe(en['editorStatus.rerender'])
    alert.get<HTMLElement>('button').element.focus()
    await alert.get('button').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('.editor3__kept').exists()).toBe(false))
    expect(state.rendered).toEqual(['p1'])
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('.block-fields__title').element))
    expect(wrapper.find('.block-tree__error-dot').exists()).toBe(false)
    wrapper.unmount()
  })

  it('say where the cause of an error is found and offer the same, and the structure how many failures it does not mark', async () => {
    const { wrapper } = await editorOf(
      '/start: Block "hero" (position 1, id b1) failed to render: TypeError\n15 more; the server log has the message',
    )
    const alert = wrapper.get('.editor3__kept')
    expect(alert.text()).toContain(en['editorStatus.failure.block'])
    expect(alert.text()).toContain(en['editorStatus.failure.adminOne'])
    expect(alert.text()).toContain('Or render page again once the error is repaired.')
    expect(alert.get('button').text()).toBe(en['editorStatus.rerender'])
    expect(wrapper.get('.block-tree__unmarked').text()).toBe(en['blocks.renderFailedUnmarked'].replace('{count}', '15'))
    wrapper.unmount()
  })
})
