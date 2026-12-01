import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import MediaLibrary from './MediaLibrary.vue'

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

function media(id: string, filename: string, folder: string): MediaItem {
  return {
    id, filename, folder, contentType: 'image/jpeg', size: 10, path: `/media/${id}/${filename}`, available: true,
    createdAt: 1, updatedAt: 1, provenance: { origin: 'human' }, width: null, height: null, alt: null, title: null,
    description: null, variants: [], variantCounts: { done: 0, pending: 0, error: 0, failed: 0 }, focus: null, framing: { focus: null, crops: {}, width: null, height: null, ratios: [] },
  }
}

const everything = [media('a', 'cover.jpg', ''), media('b', 'logo.png', 'brand/2026'), media('c', 'logo-old.png', 'brand')]
const requests: Record<string, unknown>[] = []
const unregisterAll: (() => void)[] = []

beforeEach(async () => {
  requests.length = 0
  localStorage.removeItem('kestrel-media-view')
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(registerEndpoint('/api/media/folders', {
    method: 'GET',
    handler: () => [{ folder: 'brand', count: 1 }, { folder: 'brand/2026', count: 1 }, { folder: 'other', count: 0 }],
  }))
  unregisterAll.push(registerEndpoint('/api/media', {
    method: 'GET',
    handler: (event) => {
      const query = getQuery(event)
      requests.push({ ...query })
      const q = typeof query.q === 'string' ? query.q : ''
      const inScope = typeof query.folder === 'string' ? everything.filter((f) => f.folder === query.folder) : everything
      const items = q ? inScope.filter((f) => f.filename.includes(q)) : inScope
      return { items, total: items.length }
    },
  }))
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
  localStorage.removeItem('kestrel-media-view')
})

async function mountLibrary(props: Record<string, unknown> = {}) {
  const wrapper = await mountSuspended(MediaLibrary, { props, attachTo: document.body })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

async function search(wrapper: Awaited<ReturnType<typeof mountLibrary>>, value: string) {
  await wrapper.get('input[type="search"]').setValue(value)
}

describe('MediaLibrary search', () => {
  it('lists the root folder with its subfolders and no folder line before a search', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))

    expect(requests[0]).toMatchObject({ folder: '' })
    expect(wrapper.find('[data-test="folder-brand"]').exists()).toBe(true)
    expect(wrapper.find('.media-grid__folder').exists()).toBe(false)
  })

  it('searches every folder, shows the folder of each hit and leaves the subfolder tiles out', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))

    await search(wrapper, 'logo')

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-b"]').exists()).toBe(true))
    const request = requests.at(-1)
    expect(request).toMatchObject({ q: 'logo' })
    expect(request).not.toHaveProperty('folder')
    expect(wrapper.find('[data-test="file-a"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="folder-brand"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="folder-other"]').exists()).toBe(false)
    expect(wrapper.get('[data-test="file-b"] .media-grid__folder').text()).toBe('brand/2026')
    expect(wrapper.get('[data-test="file-c"] .media-grid__folder').text()).toBe('brand')
  })

  it('shows the folder column in the table view and no parent row while searching', async () => {
    localStorage.setItem('kestrel-media-view', 'table')
    const wrapper = await mountLibrary({ initialFolder: 'brand', pick: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="row-file-c"]').exists()).toBe(true))
    expect(wrapper.find('[data-test="row-folder-up"]').exists()).toBe(true)
    expect(wrapper.findAll('thead th').map((th) => th.text())).not.toContain(en['media.colFolder'])

    await search(wrapper, 'logo')

    await vi.waitFor(() => expect(wrapper.find('[data-test="row-file-b"]').exists()).toBe(true))
    expect(wrapper.findAll('thead th').map((th) => th.text())).toContain(en['media.colFolder'])
    expect(wrapper.get('[data-test="row-file-b"] .media-table__folder').text()).toBe('brand/2026')
    expect(wrapper.find('[data-test="row-folder-up"]').exists()).toBe(false)
    expect(requests.at(-1)).not.toHaveProperty('folder')
  })

  it('returns to the folder listing when the search is cleared', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))
    await search(wrapper, 'logo')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(false))

    await search(wrapper, '')

    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-brand"]').exists()).toBe(true))
    expect(requests.at(-1)).toMatchObject({ folder: '' })
    expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true)
    expect(wrapper.find('.media-grid__folder').exists()).toBe(false)
  })

  it('says that nothing matches instead of calling the folder empty', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))

    await search(wrapper, 'zzz')

    await vi.waitFor(() => expect(wrapper.get('.media-library__empty').text()).toBe(en['media.searchEmpty']))
  })
})
