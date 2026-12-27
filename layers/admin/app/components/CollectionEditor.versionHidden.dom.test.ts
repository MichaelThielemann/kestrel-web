import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import type { EditorExpose } from '../utils/editor-expose'
import CollectionEditor from './CollectionEditor.vue'

const { schema } = vi.hoisted(() => {
  const titleField: SerializedField = { type: 'text', required: true, unique: false, localized: true, label: 'Title' }
  const collection = (name: string, mode: 'multi' | 'single', flags: object): AdminSchema['collections'][number] => ({
    name,
    mode,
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
    fields: { title: titleField },
    fieldLayout: [{ kind: 'row', fields: ['title'], tracks: [1] }],
    capabilities:
      mode === 'multi'
        ? {
            readAny: { method: 'GET', path: `/admin/${name}/:id` },
            create: { method: 'POST', path: `/${name}` },
            update: { method: 'PATCH', path: `/${name}/:id` },
          }
        : { getAny: { method: 'GET', path: `/admin/${name}` }, set: { method: 'PUT', path: `/${name}` } },
    ...flags,
  })
  const schema: AdminSchema = {
    locales: { all: ['en'], primary: 'en', prefixPrimary: false },
    collections: [
      collection('hiddenNotes', 'multi', { versionHidden: true }),
      collection('partNotes', 'multi', { partial: true }),
      collection('hiddenSettings', 'single', { versionHidden: true }),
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
})

const NOTE: Document = { id: 'n1', title: 'Tides', createdAt: 0, updatedAt: 0 }

const exposed = (vm: unknown) => boundaryCast<EditorExpose>(vm, 'host')

async function mountEditor(collection: string, id: string, answer: object) {
  const writes: string[] = []
  const { updatedAt: _, ...cut } = { ...NOTE, ...answer }
  const path = id === 'single' ? collection : `${collection}/${id}`
  unregisterAll.push(
    registerEndpoint(`/api/admin/${path}`, { method: 'GET', handler: () => cut }),
    registerEndpoint(`/api/${path}`, {
      method: id === 'single' ? 'PUT' : 'PATCH',
      handler: () => (writes.push(path), cut),
    }),
  )
  const wrapper = await mountSuspended(CollectionEditor, {
    props: { collection, id, actions: false },
    attachTo: document.body,
  })
  return { wrapper, writes }
}

const SAID = `${en['editor.viewOnlyLead']} ${en['error.versionHidden']}`

describe('an entry whose version the account does not see', () => {
  it.each([
    ['hiddenNotes', 'n1'],
    ['hiddenSettings', 'single'],
  ])('opens view only with cause and fix (%s)', async (collection, id) => {
    const { wrapper } = await mountEditor(collection, id, {})
    const notice = wrapper.get('.editor__view-only').text()
    expect(notice).toContain(SAID)
    expect(notice).toContain(`Fix: ${en['error.versionHidden.fix']}`)
    expect(wrapper.get('input').attributes('readonly')).toBeDefined()
    expect(exposed(wrapper.vm).pageUpdatedAt).toBeNull()
    wrapper.unmount()
  })

  it('is never saved, neither by submitting the form nor by a change of its state', async () => {
    const { wrapper, writes } = await mountEditor('hiddenNotes', 'n1', {})
    await wrapper.get('input').setValue('Floods')
    await wrapper.get('form').trigger('submit')
    await exposed(wrapper.vm).setStatus('published')
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(writes).toEqual([])
    wrapper.unmount()
  })

  it('can still be created', async () => {
    const { wrapper } = await mountEditor('hiddenNotes', 'new', {})
    expect(wrapper.find('.editor__view-only').exists()).toBe(false)
    expect(wrapper.get('input').attributes('readonly')).toBeUndefined()
    wrapper.unmount()
  })
})

it('stays editable where the account sees the version and the answer holds none', async () => {
  const { wrapper } = await mountEditor('partNotes', 'n1', {})
  expect(wrapper.find('.editor__view-only').exists()).toBe(false)
  expect(exposed(wrapper.vm).pageUpdatedAt).toBeUndefined()
  wrapper.unmount()
})
