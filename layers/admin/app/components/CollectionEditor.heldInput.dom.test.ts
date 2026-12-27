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
  const linked: AdminSchema['collections'][number] = {
    ...settings,
    name: 'heldLink',
    fields: { link: { type: 'link', required: false, unique: false, localized: false, label: 'Link' } },
    fieldLayout: [{ kind: 'row', fields: ['link'], tracks: [1] }],
    capabilities: { get: { method: 'GET', path: '/heldLink' }, set: { method: 'PUT', path: '/heldLink' } },
  }
  const schema: AdminSchema = {
    locales: { all: ['de'], primary: 'de', prefixPrimary: false },
    collections: [settings, linked],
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

async function mountStored(page = false) {
  const written = vi.fn()
  unregisterAll.push(
    registerEndpoint('/api/heldHome', {
      method: 'GET',
      handler: (): Document => ({ id: 'single', meta: { a: 1 }, createdAt: 0, updatedAt: 5 }),
    }),
    registerEndpoint('/api/heldHome', {
      method: 'PUT',
      handler: () => {
        written()
        return { id: 'single', meta: { a: 1 }, createdAt: 0, updatedAt: 6 }
      },
    }),
  )
  const wrapper = page
    ? await mountSuspended(SingletonEditor, {
        props: { collection: 'heldHome', title: 'Home' },
        attachTo: document.body,
      })
    : await mountSuspended(CollectionEditor, {
        props: { collection: 'heldHome', id: 'single' },
        attachTo: document.body,
      })
  await vi.waitFor(() => expect(wrapper.find('textarea').exists()).toBe(true))
  return { wrapper, written }
}

const leave = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

describe('CollectionEditor with input a field cannot take', () => {
  it('counts it as a change, so the page warns before it is left', async () => {
    const { wrapper } = await mountStored(true)
    const editor = () =>
      boundaryCast<{ dirty: boolean; canSave: boolean }>(wrapper.findComponent(CollectionEditor).vm, 'host')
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

    await vi.waitFor(() =>
      expect(wrapper.get('.ui-field__error').text()).toBe(
        `${en['validation.invalidJson']}${en['fix.label']}: ${en['validation.invalidJson.fix']}`,
      ),
    )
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

describe('CollectionEditor with a link text that has no address', () => {
  it('has nothing to save and still asks before the page is left', async () => {
    unregisterAll.push(
      registerEndpoint('/api/heldLink', {
        method: 'GET',
        handler: (): Document => ({ id: 'single', link: null, createdAt: 0, updatedAt: 5 }),
      }),
    )
    const wrapper = await mountSuspended(SingletonEditor, {
      props: { collection: 'heldLink', title: 'Home' },
      attachTo: document.body,
    })
    await vi.waitFor(() =>
      expect(wrapper.find(`button[aria-label="${en['field.link.settings']}"]`).exists()).toBe(true),
    )
    expect(leave()).toBe(false)

    await wrapper.get(`button[aria-label="${en['field.link.settings']}"]`).trigger('click')
    const textInput = () => {
      const label = [...document.body.querySelectorAll('label')].find(
        (node) => node.textContent.trim() === en['field.link.text'],
      )
      return label ? document.getElementById(label.htmlFor) : null
    }
    await vi.waitFor(() => expect(textInput()).not.toBeNull())
    const input = boundaryCast<HTMLInputElement>(textInput(), 'host')
    input.value = 'Read on'
    input.dispatchEvent(new Event('input'))

    await vi.waitFor(() => expect(leave()).toBe(true))
    expect(boundaryCast<{ dirty: boolean }>(wrapper.findComponent(CollectionEditor).vm, 'host').dirty).toBe(false)
    wrapper.unmount()
  })
})

describe('CollectionEditor with a held link text and the ways its content can be replaced', () => {
  const textField = async (wrapper: Awaited<ReturnType<typeof mountStored>>['wrapper'], value: string) => {
    await vi.waitFor(() =>
      expect(wrapper.find(`button[aria-label="${en['field.link.settings']}"]`).exists()).toBe(true),
    )
    await wrapper.get(`button[aria-label="${en['field.link.settings']}"]`).trigger('click')
    const textInput = () => {
      const label = [...document.body.querySelectorAll('label')].find(
        (node) => node.textContent.trim() === en['field.link.text'],
      )
      return label ? document.getElementById(label.htmlFor) : null
    }
    await vi.waitFor(() => expect(textInput()).not.toBeNull())
    const input = boundaryCast<HTMLInputElement>(textInput(), 'host')
    input.value = value
    input.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(leave()).toBe(true))
  }
  const editorOf = (wrapper: { findComponent: (component: typeof CollectionEditor) => { vm: unknown } }) =>
    boundaryCast<{ leaveText: () => string | undefined }>(wrapper.findComponent(CollectionEditor).vm, 'host')

  it('names what is lost where nothing else would be', async () => {
    unregisterAll.push(
      registerEndpoint('/api/heldLink', {
        method: 'GET',
        handler: (): Document => ({ id: 'single', link: null, createdAt: 0, updatedAt: 5 }),
      }),
    )
    const wrapper = await mountSuspended(SingletonEditor, {
      props: { collection: 'heldLink', title: 'Home' },
      attachTo: document.body,
    })
    await textField(wrapper, 'Read on')

    expect(editorOf(wrapper).leaveText()).toBe(
      'The link text in “Link” will be lost: without an address it is not saved.',
    )
    wrapper.unmount()
  })

  it('does not take over a newer stored record unasked', async () => {
    let reads = 0
    unregisterAll.push(
      registerEndpoint('/api/heldLink', {
        method: 'GET',
        handler: (): Document =>
          ++reads === 1
            ? { id: 'single', link: null, createdAt: 0, updatedAt: 5 }
            : { id: 'single', link: { type: 'external', url: 'https://server.example' }, createdAt: 0, updatedAt: 6 },
      }),
    )
    const wrapper = await mountSuspended(SingletonEditor, {
      props: { collection: 'heldLink', title: 'Home' },
      attachTo: document.body,
    })
    await textField(wrapper, 'Read on')

    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(reads).toBeGreaterThan(1))
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(leave()).toBe(true)
    wrapper.unmount()
  })

  it('drops an anchor its link type leaves out once the change is saved', async () => {
    let row: Document = {
      id: 'single',
      link: { type: 'internal', collection: 'pages', id: 'p1', hash: 'team' },
      createdAt: 0,
      updatedAt: 5,
    }
    unregisterAll.push(
      registerEndpoint('/api/heldLink', { method: 'GET', handler: () => row }),
      registerEndpoint('/api/heldLink', {
        method: 'PUT',
        handler: () => (row = { ...row, link: { type: 'external', url: 'https://example.com' }, updatedAt: 6 }),
      }),
    )
    const wrapper = await mountSuspended(SingletonEditor, {
      props: { collection: 'heldLink', title: 'Home' },
      attachTo: document.body,
    })
    const types = () => wrapper.get(`[aria-label="${en['field.link.link_type']}"]`).findAll('button')
    await vi.waitFor(() => expect(wrapper.find(`[aria-label="${en['field.link.link_type']}"]`).exists()).toBe(true))
    await types()[1]!.trigger('click')
    const address = wrapper.get('input[inputmode="url"]')
    boundaryCast<HTMLInputElement>(address.element, 'host').value = 'https://example.com'
    await address.trigger('input')
    await vi.waitFor(() => expect(wrapper.find('.ui-field__warning').exists()).toBe(true))

    await wrapper.get('form').trigger('submit')

    await vi.waitFor(() => expect(leave()).toBe(false))
    expect(wrapper.find('.ui-field__warning').exists()).toBe(false)
    wrapper.unmount()
  })
})
