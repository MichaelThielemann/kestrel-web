import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import CollectionEditor from './CollectionEditor.vue'
import SingletonEditor from './SingletonEditor.vue'

const { schema } = vi.hoisted(() => {
  const meta: SerializedField = { type: 'json', required: false, unique: false, localized: false, label: 'Meta' }
  const settings: AdminSchema['collections'][number] = {
    name: 'heldHome',
    mode: 'single',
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
    fields: { meta },
    fieldLayout: [{ kind: 'row', fields: ['meta'], tracks: [1] }],
    editorOwned: [],
    capabilities: { get: { method: 'GET', path: '/heldHome' }, set: { method: 'PUT', path: '/heldHome' } },
  }
  const schema: AdminSchema = { locales: { all: ['de'], primary: 'de', prefixPrimary: false }, collections: [settings], features: [], capabilities: {} }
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
  document.body.innerHTML = ''
})

async function mountStored(page = false) {
  const written = vi.fn()
  unregisterAll.push(
    registerEndpoint('/api/heldHome', { method: 'GET', handler: (): Document => ({ id: 'single', meta: { a: 1 }, createdAt: 0, updatedAt: 5 }) }),
    registerEndpoint('/api/heldHome', { method: 'PUT', handler: () => { written(); return { id: 'single', meta: { a: 1 }, createdAt: 0, updatedAt: 6 } } }),
  )
  const wrapper = page
    ? await mountSuspended(SingletonEditor, { props: { collection: 'heldHome', title: 'Home' }, attachTo: document.body })
    : await mountSuspended(CollectionEditor, { props: { collection: 'heldHome', id: 'single' }, attachTo: document.body })
  await vi.waitFor(() => expect(wrapper.find('textarea').exists()).toBe(true))
  return { wrapper, written }
}

const leave = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

describe('CollectionEditor with input a field cannot take', () => {
  it('counts it as a change, so the page warns before it is left', async () => {
    const { wrapper } = await mountStored(true)
    const editor = () => boundaryCast<{ dirty: boolean, canSave: boolean }>(wrapper.findComponent(CollectionEditor).vm, 'host')
    expect(editor().dirty).toBe(false)
    expect(leave()).toBe(false)

    await wrapper.get('textarea').setValue('{ "a": ')

    expect(editor().dirty).toBe(true)
    expect(editor().canSave).toBe(true)
    expect(leave()).toBe(true)
    wrapper.unmount()
  })

  it('answers a save by naming the field and writes nothing', async () => {
    const { wrapper, written } = await mountStored()
    await wrapper.get('textarea').setValue('{ "a": ')

    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => expect(wrapper.get('.ui-field__error').text()).toBe(`${en['validation.invalidJson']}${en['fix.label']}: ${en['validation.invalidJson.fix']}`))
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('textarea').element))
    expect(written).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('holds nothing once the input is taken back', async () => {
    const { wrapper } = await mountStored(true)
    await wrapper.get('textarea').setValue('{ "a": ')
    await wrapper.get('textarea').setValue('{ "a": 1 }')

    const editor = boundaryCast<{ dirty: boolean }>(wrapper.findComponent(CollectionEditor).vm, 'host')
    expect(editor.dirty).toBe(false)
    expect(leave()).toBe(false)
    wrapper.unmount()
  })
})
