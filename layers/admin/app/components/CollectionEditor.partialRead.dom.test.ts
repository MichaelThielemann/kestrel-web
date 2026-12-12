import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { de } from '#kestrel-admin/i18n/de'
import { en } from '#kestrel-admin/i18n/en'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  const bodyField: SerializedField = { type: 'json', required: false, unique: false, localized: true, label: 'Body' }
  const single = (name: string, options: { getAny: boolean; omitting: boolean }): AdminSchema['collections'][number] => ({
    name,
    mode: 'single',
    translatable: true,
    routed: false,
    published: false,
    hasSlug: false,
    seo: false,
    status: false,
    layoutField: false,
    blocks: { enabled: true, ...(options.omitting ? { publicReadsOmitHidden: true } : {}) },
    editor: 'blocks',
    nav: true,
    placement: 'rail',
    fields: { title: titleField, body: bodyField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    editorOwned: ['body'],
    capabilities: {
      get: { method: 'GET', path: `/${name}` },
      set: { method: 'PUT', path: `/${name}` },
      ...(options.getAny ? { getAny: { method: 'GET', path: `/admin/${name}` } } : {}),
    },
  })
  const schema: AdminSchema = {
    locales: { all: ['de', 'en'], primary: 'de', prefixPrimary: false },
    collections: [
      single('strippedHome', { getAny: false, omitting: true }),
      single('fullHome', { getAny: true, omitting: true }),
      single('sharedHome', { getAny: false, omitting: false }),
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

function storedSingle(): Document {
  return { id: 'single', title: 'Start', body: [{ id: 'b1', type: 'hero', props: { heading: 'Willkommen' } }], createdAt: 0, updatedAt: 0, _translations: { de: true } }
}

function exposesSetStatus(value: unknown): value is { setStatus: (next: string) => Promise<void> } {
  return typeof value === 'object' && value !== null && 'setStatus' in value && typeof value.setStatus === 'function'
}

async function mountSingle(collection: string) {
  const reads: string[] = []
  const writes: string[] = []
  unregisterAll.push(
    registerEndpoint(`/api/${collection}`, { method: 'GET', handler: () => (reads.push('get'), storedSingle()) }),
    registerEndpoint(`/api/admin/${collection}`, { method: 'GET', handler: () => (reads.push('getAny'), storedSingle()) }),
    registerEndpoint(`/api/${collection}`, { method: 'PUT', handler: () => (writes.push('set'), storedSingle()) }),
  )
  const wrapper = await mountSuspended(CollectionEditor, { props: { collection, id: 'single', actions: false }, attachTo: document.body })
  return { wrapper, reads, writes }
}

describe('a block single whose public read leaves hidden blocks out, opened without its editor read', () => {
  it('opens view only and says why without naming a permission', async () => {
    const { wrapper } = await mountSingle('strippedHome')
    const notice = wrapper.get('.editor__view-only').text()
    expect(notice).toBe(en['editor.viewOnlyPartial'])
    expect(notice).not.toMatch(/manage|getAny|\.read|\.write/)
    expect(de['editor.viewOnlyPartial']).toMatch(/^Nur Ansicht\./)
    wrapper.unmount()
  })

  it('offers no block controls and shows the fields read only', async () => {
    const { wrapper } = await mountSingle('strippedHome')
    expect(wrapper.find('.editor3__tree .block-tree__add').exists()).toBe(false)
    expect(wrapper.find('.editor3__tree .block-tree__handle').exists()).toBe(false)
    expect(wrapper.get('.editor3__fields input').attributes('readonly')).toBeDefined()
    wrapper.unmount()
  })

  it('never saves, neither by submitting the form nor by a keyboard shortcut', async () => {
    const { wrapper, writes } = await mountSingle('strippedHome')
    const input = wrapper.get('.editor3__fields input')
    await input.setValue('Geändert')
    await input.trigger('keydown', { key: 'Enter' })
    await input.trigger('keydown', { key: 's', ctrlKey: true })
    await input.trigger('keydown', { key: 'z', ctrlKey: true })
    await wrapper.get('form').trigger('submit')
    const exposed: unknown = wrapper.vm
    if (!exposesSetStatus(exposed)) throw new Error('the editor exposes no setStatus')
    await exposed.setStatus('published')
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(writes).toEqual([])
    wrapper.unmount()
  })
})

describe('a block single the caller can load in full', () => {
  it('loads from the editor read and stays editable', async () => {
    const { wrapper, reads } = await mountSingle('fullHome')
    expect(reads).toEqual(['getAny'])
    expect(wrapper.find('.editor__view-only').exists()).toBe(false)
    expect(wrapper.get('.editor3__fields input').attributes('readonly')).toBeUndefined()
    wrapper.unmount()
  })

  it('stays editable when its one read keeps hidden blocks', async () => {
    const { wrapper, reads } = await mountSingle('sharedHome')
    expect(reads).toEqual(['get'])
    expect(wrapper.find('.editor__view-only').exists()).toBe(false)
    wrapper.unmount()
  })
})
