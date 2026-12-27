import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import MediaLibrary from './MediaLibrary.vue'
import { useSchema } from '#kestrel-admin/composables/useSchema'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    listMediaFolders: { method: 'GET', path: '/media/folders' },
    listMedia: { method: 'GET', path: '/media' },
    createMediaFolder: { method: 'POST', path: '/media/folders' },
    updateMedia: { method: 'PATCH', path: '/media/:id' },
  },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const logo: MediaItem = {
  id: 'logo',
  filename: 'logo.png',
  folder: '',
  contentType: 'image/png',
  size: 10,
  path: '/media/logo/logo.png',
  available: true,
  createdAt: 1,
  updatedAt: 1,
  provenance: { origin: 'human' },
  textOrigin: { alt: null, description: null, title: null },
  width: null,
  height: null,
  alt: null,
  title: null,
  description: null,
  variants: [],
  variantCounts: { done: 0, pending: 0, error: 0, failed: 0 },
  focus: null,
  framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
}

const unregisterAll: (() => void)[] = []
const gate = { failFolder: false }

beforeEach(async () => {
  gate.failFolder = false
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  unregisterAll.push(
    registerEndpoint('/api/media/folders', {
      method: 'GET',
      handler: () => [],
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/media/folders', {
      method: 'POST',
      handler: () => {
        if (gate.failFolder) throw createError({ statusCode: 409, data: { error: 'folder exists', code: 'CONFLICT' } })
        return { folder: 'new', count: 0 }
      },
    }),
  )
  unregisterAll.push(registerEndpoint('/api/media', { method: 'GET', handler: () => ({ items: [logo], total: 1 }) }))
  unregisterAll.push(
    registerEndpoint('/api/media/logo', {
      method: 'PATCH',
      handler: () => {
        throw createError({ statusCode: 409, data: { error: 'name taken', code: 'CONFLICT' } })
      },
    }),
  )
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

const dialog = () => document.body.querySelector('.ui-dialog__content')
const buttonIn = (root: Element, label: string) =>
  Array.from(root.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  )

async function mountLibrary() {
  const wrapper = await mountSuspended(MediaLibrary, { attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('[data-test="file-logo"]').exists()).toBe(true))
  return wrapper
}

async function failRename(wrapper: Awaited<ReturnType<typeof mountLibrary>>) {
  await wrapper.get('[data-test="file-logo"]').trigger('contextmenu')
  await vi.waitFor(() => expect(document.body.querySelector('[role="menuitem"]')).toBeTruthy())
  const item = Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
    (el) => el.textContent?.trim() === en['media.menu.rename'],
  )
  if (!item) throw new Error('expected a Rename menu item')
  item.click()
  await vi.waitFor(() => expect(dialog()).toBeTruthy())
  const input = dialog()?.querySelector('input')
  if (!input) throw new Error('expected the rename field')
  input.value = 'taken.png'
  input.dispatchEvent(new Event('input'))
  await vi.waitFor(() => expect(buttonIn(dialog()!, en['media.rename'])?.disabled).toBe(false))
  buttonIn(dialog()!, en['media.rename'])?.click()
  await vi.waitFor(() => expect(dialog()?.querySelector('.ui-alert--error')).toBeTruthy())
  buttonIn(dialog()!, en['common.cancel'])?.click()
  await vi.waitFor(() => expect(dialog()).toBeNull())
}

describe('MediaLibrary new folder dialog', () => {
  it('opens without the error of an earlier failed action and shows its own error when the creation fails', async () => {
    const wrapper = await mountLibrary()
    await failRename(wrapper)
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(true))

    await wrapper
      .get('.media-toolbar__actions')
      .findAll('button')
      .find((b) => b.text() === en['mediaToolbar.newFolder'])
      ?.trigger('click')

    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    expect(dialog()?.querySelector('.ui-alert')).toBeNull()

    gate.failFolder = true
    const input = dialog()?.querySelector('input')
    if (!input) throw new Error('expected the folder name field')
    input.value = 'new'
    input.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(buttonIn(dialog()!, en['common.create'])?.disabled).toBe(false))
    buttonIn(dialog()!, en['common.create'])?.click()

    await vi.waitFor(() => expect(dialog()?.querySelector('.ui-alert--error')).toBeTruthy())
  })

  it('opens empty again after its own failed creation was cancelled', async () => {
    const wrapper = await mountLibrary()
    gate.failFolder = true
    const open = async () =>
      wrapper
        .get('.media-toolbar__actions')
        .findAll('button')
        .find((b) => b.text() === en['mediaToolbar.newFolder'])
        ?.trigger('click')
    await open()
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    const input = dialog()?.querySelector('input')
    if (!input) throw new Error('expected the folder name field')
    input.value = 'new'
    input.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(buttonIn(dialog()!, en['common.create'])?.disabled).toBe(false))
    buttonIn(dialog()!, en['common.create'])?.click()
    await vi.waitFor(() => expect(dialog()?.querySelector('.ui-alert--error')).toBeTruthy())
    buttonIn(dialog()!, en['common.cancel'])?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())

    await open()

    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    expect(dialog()?.querySelector('.ui-alert')).toBeNull()
  })

  it('drops its own error as soon as the name is edited', async () => {
    const wrapper = await mountLibrary()
    gate.failFolder = true
    await wrapper
      .get('.media-toolbar__actions')
      .findAll('button')
      .find((b) => b.text() === en['mediaToolbar.newFolder'])
      ?.trigger('click')
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    const input = dialog()?.querySelector('input')
    if (!input) throw new Error('expected the folder name field')
    input.value = 'new'
    input.dispatchEvent(new Event('input'))
    await vi.waitFor(() => expect(buttonIn(dialog()!, en['common.create'])?.disabled).toBe(false))
    buttonIn(dialog()!, en['common.create'])?.click()
    await vi.waitFor(() => expect(dialog()?.querySelector('.ui-alert--error')).toBeTruthy())

    input.value = 'newer'
    input.dispatchEvent(new Event('input'))

    await vi.waitFor(() => expect(dialog()?.querySelector('.ui-alert')).toBeNull())
  })

  it('puts the focus in the name field when it opens', async () => {
    const wrapper = await mountLibrary()
    await wrapper
      .get('.media-toolbar__actions')
      .findAll('button')
      .find((b) => b.text() === en['mediaToolbar.newFolder'])
      ?.trigger('click')
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    await vi.waitFor(() => expect(document.activeElement).toBe(dialog()?.querySelector('input')))
  })
})
