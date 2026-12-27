import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema } from '#kestrel-admin/types/api'
import MediaLibrary from './MediaLibrary.vue'
import { useSchema } from '#kestrel-admin/composables/useSchema'

const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: {
    listMediaFolders: { method: 'GET', path: '/media/folders' },
    listMedia: { method: 'GET', path: '/media' },
  },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const down = { list: false, folders: false }
let heldList: Promise<void> | null = null
const folders: { folder: string; count: number }[] = []
let held: Promise<void> | null = null
const unregisterAll: (() => void)[] = []

beforeEach(async () => {
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(
    registerEndpoint('/api/media/folders', {
      method: 'GET',
      handler: async (event) => {
        await held
        if (!down.folders) return folders
        setResponseStatus(event, 500)
        return { error: 'boom', code: 'INTERNAL' }
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/media', {
      method: 'GET',
      handler: async (event) => {
        await heldList
        if (!down.list) return { items: [], total: 0 }
        setResponseStatus(event, 500)
        return { error: 'boom', code: 'INTERNAL' }
      },
    }),
  )
  await useSchema().load()
})

afterEach(() => {
  down.list = false
  down.folders = false
  folders.length = 0
  held = null
  heldList = null
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

describe('MediaLibrary when loading fails', () => {
  it.each([
    ['the listing in the library', 'list', false],
    ['the folders in the library', 'folders', false],
    ['the listing in the picker', 'list', true],
    ['the folders in the picker', 'folders', true],
  ] as const)(
    'offers to load again after %s failed, and drops the message once it worked',
    async (_label, what, pick) => {
      down[what] = true
      const wrapper = await mountSuspended(MediaLibrary, { props: { pick }, attachTo: document.body })
      onTestFinished(() => wrapper.unmount())
      await vi.waitFor(() => expect(wrapper.find('[data-test="media-retry"]').exists()).toBe(true))

      const alert = wrapper.get('.ui-alert--error')
      expect(alert.text()).toContain(en['media.loadError'].replace(/\.$/, ''))
      expect(alert.find(`button[aria-label^="${en['error.idCopy'].split('{id}')[0]}"]`).exists()).toBe(true)
      expect(wrapper.get('[data-test="media-retry"]').text()).toBe(en['common.retry'])

      down[what] = false
      await wrapper.get('[data-test="media-retry"]').trigger('click')

      await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(false))
      expect(document.activeElement).toBe(wrapper.element)
    },
  )

  it('switches the path editor off and asks for no file to be chosen after a failed load', async () => {
    down.list = true
    const wrapper = await mountSuspended(MediaLibrary, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(true))

    expect(wrapper.get('[data-test="path-edit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).not.toContain(en['mediaDetail.empty'])
  })

  it('leaves the focus where it is when the first load fails, so the page is still entered at its start', async () => {
    down.list = true
    const wrapper = await mountSuspended(MediaLibrary, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(document.activeElement).toBe(document.body)
  })

  it('keeps focus on the library when a folder opened by keyboard fails to load', async () => {
    folders.push({ folder: 'team', count: 1 })
    const wrapper = await mountSuspended(MediaLibrary, { props: { pick: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-team"]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.text()).not.toContain(en['media.loading']))
    const tile = wrapper.get('[data-test="folder-team"]')
    const opener = tile.element.querySelector('button') ?? tile.element
    if (!(opener instanceof HTMLElement)) throw new Error('expected a focusable folder')
    down.list = true
    opener.focus()
    opener.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))

    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(true))
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.element))
  })

  it('keeps focus on the library when a folder opened before the first file list fails to load', async () => {
    folders.push({ folder: 'team', count: 1 })
    let answer: () => void = () => {}
    heldList = new Promise<void>((resolve) => {
      answer = resolve
    })
    const wrapper = await mountSuspended(MediaLibrary, { props: { pick: true }, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-team"]').exists()).toBe(true))
    const tile = wrapper.get('[data-test="folder-team"]')
    const opener = tile.element.querySelector('button') ?? tile.element
    if (!(opener instanceof HTMLElement)) throw new Error('expected a focusable folder')
    down.list = true
    opener.focus()
    opener.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    answer()

    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(true))
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.element), { timeout: 3000 })
  })

  it('shows the retry as busy while the folders are asked for again', async () => {
    down.folders = true
    const wrapper = await mountSuspended(MediaLibrary, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-retry"]').exists()).toBe(true))
    let answer: () => void = () => {}
    held = new Promise<void>((resolve) => {
      answer = resolve
    })

    await wrapper.get('[data-test="media-retry"]').trigger('click')

    expect(wrapper.get('[data-test="media-retry"]').attributes('aria-busy')).toBe('true')
    down.folders = false
    answer()
    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(false))
  })
})
