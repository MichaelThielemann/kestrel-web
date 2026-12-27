import { getQuery } from 'h3'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, nextTick } from 'vue'
import type { AdminSchema, MediaFolder, MediaItem } from '#kestrel-admin/types/api'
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
  },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function file(id: string, folder: string): MediaItem {
  return {
    id,
    filename: `${id}.png`,
    folder,
    contentType: 'image/png',
    size: 10,
    path: `/media/${id}/${id}.png`,
    available: true,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: null,
    height: null,
    alt: 'x',
    title: null,
    description: null,
    variants: [],
    variantCounts: { done: 1, pending: 0, error: 0, failed: 0 },
    focus: null,
    framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
  }
}

const folders: MediaFolder[] = [
  { folder: 'brand', count: 1 },
  { folder: 'brand/logos', count: 2 },
  { folder: 'events', count: 5 },
]
const unregisterAll: (() => void)[] = []
const asked: Record<string, unknown>[] = []

beforeEach(async () => {
  asked.length = 0
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  unregisterAll.push(registerEndpoint('/api/media/folders', { method: 'GET', handler: () => folders }))
  unregisterAll.push(
    registerEndpoint('/api/media', {
      method: 'GET',
      handler: (event) => {
        const query = getQuery(event)
        asked.push({ ...query })
        if (query.folder === undefined) return { items: [], total: 9 }
        return { items: [file(`in-${String(query.folder) || 'top'}`, String(query.folder))], total: 1 }
      },
    }),
  )
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  localStorage.clear()
})

async function mountLibrary(props: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(MediaLibrary, { props, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  await vi.waitFor(() => expect(wrapper.find('[data-test="tree-events"]').exists()).toBe(true))
  return wrapper
}

describe('MediaLibrary folder tree', () => {
  it('draws the folders with the files below each, and all media with the total of the whole library', async () => {
    const wrapper = await mountLibrary()

    await vi.waitFor(() => expect(wrapper.get('[data-test="tree-root"] .media-folders__count').text()).toBe('9'))
    expect(wrapper.findAll('[data-test="media-folders"] [role="treeitem"]').map((el) => el.text())).toEqual([
      'All media99 files',
      'brand33 files',
      'events55 files',
    ])
  })

  it('lists the files of the folder of a clicked row and marks the row', async () => {
    const wrapper = await mountLibrary({ pick: true })

    await wrapper.get('[data-test="tree-events"]').trigger('click')

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-in-events"]').exists()).toBe(true))
    expect(asked.some((query) => query.folder === 'events')).toBe(true)
    expect(wrapper.get('[data-test="tree-events"]').attributes('aria-selected')).toBe('true')
  })

  it('names the unit of each count for a screen reader and says one file in the singular', async () => {
    const wrapper = await mountLibrary()

    expect(wrapper.get('[data-test="tree-events"] .media-folders__vh').text()).toBe('5 files')
    expect(wrapper.get('[data-test="tree-events"] .media-folders__count').attributes('aria-hidden')).toBe('true')
  })

  it('does not raise the drop overlay for the all-media row of the tree', async () => {
    const wrapper = await mountLibrary({ pick: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-in-top"]').exists()).toBe(true))
    const dragEvent = (type: string) => {
      const e = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(e, 'dataTransfer', { value: { types: ['Files'], dropEffect: 'none' } })
      return e
    }

    wrapper.get('.media-library').element.dispatchEvent(dragEvent('dragenter'))
    wrapper.get('[data-test="tree-root"]').element.dispatchEvent(dragEvent('dragover'))
    await nextTick()

    expect(wrapper.find('.media-library__dropzone').exists()).toBe(false)
  })

  it('puts the path editor beside the folder choice on a phone', async () => {
    const wide = window.matchMedia
    onTestFinished(() => {
      window.matchMedia = wide
    })
    window.matchMedia = (media: string): MediaQueryList => ({
      matches: media.includes('max-width'),
      media,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })
    const wrapper = await mountLibrary({ pick: true })

    expect(wrapper.find('.media-folders [data-test="path-edit"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-test="path-edit"]')).toHaveLength(1)
  })

  it('opens the new-folder dialog from the plus button', async () => {
    const wrapper = await mountLibrary({ pick: true })

    await wrapper.get('[data-test="media-folders-add"]').trigger('click')

    await vi.waitFor(() => expect(document.body.querySelector('.ui-dialog__content')).toBeTruthy())
  })

  it('highlights a tree row as the drop target while a drag is over it', async () => {
    const wrapper = await mountLibrary({ pick: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-in-top"]').exists()).toBe(true))

    await wrapper.get('[data-test="tree-events"]').trigger('dragover')
    await nextTick()

    expect(wrapper.get('[data-test="tree-events"]').classes()).toContain('is-drop-target')
    await wrapper.get('.media-library').trigger('dragleave')
    expect(wrapper.get('[data-test="tree-events"]').classes()).not.toContain('is-drop-target')
  })
})
