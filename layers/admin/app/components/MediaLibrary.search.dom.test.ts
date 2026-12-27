import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getQuery, setResponseStatus } from 'h3'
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
    id,
    filename,
    folder,
    contentType: 'image/jpeg',
    size: 10,
    path: `/media/${id}/${filename}`,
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
}

const everything = [
  { ...media('a', 'cover.jpg', ''), alt: 'Harbour at dusk' },
  media('b', 'logo.png', 'brand/2026'),
  media('c', 'logo-old.png', 'brand'),
]
const requests: Record<string, unknown>[] = []
const unregisterAll: (() => void)[] = []
const gate: { hold: boolean; failing: boolean; textsRefused: boolean; release: (() => void) | null } = {
  hold: false,
  failing: false,
  textsRefused: false,
  release: null,
}
const releaseHeld = () => {
  gate.release?.()
}

beforeEach(async () => {
  requests.length = 0
  gate.hold = false
  gate.failing = false
  gate.textsRefused = false
  gate.release = null
  localStorage.removeItem('kestrel-media-view')
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(
    registerEndpoint('/api/media/folders', {
      method: 'GET',
      handler: () => [
        { folder: 'brand', count: 1 },
        { folder: 'brand/2026', count: 1 },
        { folder: 'other', count: 0 },
      ],
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/media', {
      method: 'GET',
      handler: async (event) => {
        const query = getQuery(event)
        requests.push({ ...query })
        if (gate.hold) {
          gate.hold = false
          await new Promise<void>((resolve) => {
            gate.release = resolve
          })
        }
        if (gate.textsRefused && query.texts !== undefined) {
          setResponseStatus(event, 400)
          return {
            error: 'authz.fields:media: cannot search "description"',
            code: 'VALIDATION',
            retryable: false,
            step: 'authz.fields:media?shape=list',
            details: { reason: 'unreadable-field', field: 'description' },
          }
        }
        if (gate.failing && typeof query.q === 'string')
          throw createError({ statusCode: 500, statusMessage: 'unavailable' })
        const q = typeof query.q === 'string' ? query.q : ''
        const inScope =
          typeof query.folder === 'string' ? everything.filter((f) => f.folder === query.folder) : everything
        const items = q
          ? inScope.filter((f) => f.filename.includes(q) || (query.texts !== undefined && f.alt?.includes(q)))
          : inScope
        return { items, total: items.length }
      },
    }),
  )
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
  it('asks kestrel to search the alt text, title and description with the file name', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))
    expect(requests[0]).not.toHaveProperty('texts')

    await search(wrapper, 'logo')

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-b"]').exists()).toBe(true))
    expect(requests.at(-1)).toMatchObject({ q: 'logo', texts: 'true' })
  })

  it('says under a hit which text matched, and nothing under a hit by file name', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))

    await search(wrapper, 'dusk')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"] [data-test="text-hit"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="file-a"] [data-test="text-hit"]').text()).toBe(en['media.search.hit.alt'])

    await search(wrapper, 'logo')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-b"]').exists()).toBe(true))
    expect(wrapper.find('[data-test="text-hit"]').exists()).toBe(false)
  })

  it('repeats a search without the texts and shows its hits when the role may not search them', async () => {
    gate.textsRefused = true
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))

    await search(wrapper, 'logo')

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-b"]').exists()).toBe(true))
    const searches = requests.filter((request) => request.q === 'logo')
    expect(searches).toHaveLength(2)
    expect(searches[0]).toHaveProperty('texts')
    expect(searches[1]).not.toHaveProperty('texts')
    expect(wrapper.text()).not.toContain(en['media.loadError'])
    expect(wrapper.get('[data-test="names-only"]').text()).toBe(en['mediaToolbar.namesOnly'])
  })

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
    expect(wrapper.get('[data-test="file-b"] .media-grid__folder').text()).toBe('brand › 2026')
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
    expect(wrapper.get('[data-test="row-file-b"] .media-table__folder').text()).toBe('brand › 2026')
    expect(wrapper.find('[data-test="row-folder-up"]').exists()).toBe(false)
    expect(requests.at(-1)).not.toHaveProperty('folder')
  })

  it('returns to the folder listing when the search is cleared', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))
    await search(wrapper, 'logo')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(false))

    await search(wrapper, '')

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))
    expect(requests.at(-1)).toMatchObject({ folder: '' })
    expect(wrapper.find('[data-test="folder-brand"]').exists()).toBe(true)
    expect(wrapper.find('.media-grid__folder').exists()).toBe(false)
  })

  it('says that nothing matches the words of the search instead of calling the folder empty', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))

    await search(wrapper, 'zzz')

    await vi.waitFor(() =>
      expect(wrapper.get('.media-library__empty .ui-empty__desc').text()).toBe(
        en['media.searchEmpty'].replace('{query}', 'zzz'),
      ),
    )
  })

  it('names the scope in the field, its label, the count and the empty answer', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))
    const field = wrapper.get('input[type="search"]')
    expect(field.attributes('placeholder')).toBe(en['mediaToolbar.searchPlaceholder'])
    expect(field.attributes('aria-label')).toBe(en['mediaToolbar.searchAriaLabel'])
    expect(en['mediaToolbar.searchAriaLabel']).toContain('all folders')
    expect(en['mediaToolbar.searchAriaLabel'].startsWith(en['mediaToolbar.searchPlaceholder'])).toBe(true)
    await vi.waitFor(() => expect(wrapper.get('.media-toolbar__count').text()).toBe('1 file · 3 in total'))

    await search(wrapper, 'logo')

    await vi.waitFor(() =>
      expect(wrapper.get('.media-toolbar__count').text()).toBe(
        en['mediaToolbar.resultCountSearchPlural'].replace('{n}', '2'),
      ),
    )
    await search(wrapper, 'cover')
    await vi.waitFor(() =>
      expect(wrapper.get('.media-toolbar__count').text()).toBe(
        en['mediaToolbar.resultCountSearch'].replace('{n}', '1'),
      ),
    )
  })

  it('drops the folder tiles and the stale files at once when a search starts, and back again when it ends', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))
    gate.release = null
    gate.hold = true

    await search(wrapper, 'logo')

    expect(wrapper.find('[data-test="folder-brand"]').exists()).toBe(false)
    expect(wrapper.find('[data-test="file-a"]').exists()).toBe(false)
    expect(wrapper.get('.media-library__empty').text()).toBe(en['media.loading'])
    expect(wrapper.get('.media-toolbar__count').text()).toBe(en['mediaToolbar.loading'])
    releaseHeld()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-b"]').exists()).toBe(true))
    gate.hold = true
    gate.release = null

    await search(wrapper, '')

    expect(wrapper.find('[data-test="file-b"]').exists()).toBe(false)
    expect(wrapper.find('.media-grid__folder').exists()).toBe(false)
    releaseHeld()
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-brand"]').exists()).toBe(true))
  })

  it('shows a failed search as an error and recovers when the search is cleared', async () => {
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-a"]').exists()).toBe(true))
    gate.failing = true

    await search(wrapper, 'logo')

    await vi.waitFor(() => expect(wrapper.find('.ui-alert--error').exists()).toBe(true))
    const message = wrapper.get('.ui-alert--error').text()
    expect(message).toContain(en['media.loadError'].replace(/\.$/, ''))
    expect(message).toMatch(new RegExp(`${en['error.idSegment'].replace('{id}', '')}[0-9a-f]{12}`))
    expect(message).not.toMatch(/unavailable|HTTP 500/)
    expect(wrapper.find('[data-test="folder-brand"]').exists()).toBe(false)
    expect(wrapper.get('.media-toolbar__count').text()).toBe('')
    expect(wrapper.find('input[type="search"]').attributes('disabled')).toBeUndefined()
    gate.failing = false

    await search(wrapper, '')

    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-brand"]').exists()).toBe(true))
    expect(wrapper.find('.ui-alert--error').exists()).toBe(false)
  })
})
