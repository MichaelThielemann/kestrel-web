import { messageOf } from '../utils/display-text'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
import type { AdminSchema, MediaItem } from '#kestrel-admin/types/api'
import MediaLibrary from './MediaLibrary.vue'
import { en } from '#kestrel-admin/i18n/en'
import { useToast } from '#kestrel-admin/composables/useToast'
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

const file: MediaItem = {
  id: 'img1',
  filename: 'harbour.jpg',
  folder: '',
  contentType: 'image/jpeg',
  size: 10,
  path: '/media/img1/harbour.jpg',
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

describe('MediaLibrary opening one file from a link', () => {
  const unregister: (() => void)[] = []

  beforeEach(async () => {
    unregister.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
    unregister.push(registerEndpoint('/api/media/folders', { method: 'GET', handler: () => [] }))
    unregister.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
    unregister.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: (event) => {
          const ids = getQuery(event).ids
          const items = typeof ids === 'string' && ids !== file.id ? [] : [file]
          return { items, total: items.length }
        },
      }),
    )
    await useSchema().load()
  })

  afterEach(async () => {
    unregister.splice(0).forEach((fn) => fn())
    await useRouter().replace({ query: {} })
  })

  it('opens the viewer on the file named by the query and removes the parameter', async () => {
    const wrapper = await mountSuspended(MediaLibrary, {
      props: { title: 'Media' },
      route: `/?file=${file.id}`,
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(document.body.querySelector('.media-viewer')).not.toBeNull())
    expect(useRoute().query.file).toBeUndefined()
  })

  it('stays on the library when the file is unknown', async () => {
    const wrapper = await mountSuspended(MediaLibrary, {
      props: { title: 'Media' },
      route: '/?file=gone',
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(useRoute().query.file).toBeUndefined())
    expect(document.body.querySelector('.media-viewer')).toBeNull()
    await vi.waitFor(() =>
      expect(useToast().items.at(-1)).toMatchObject({ type: 'warning', message: en['field.media.notFound'] }),
    )
  })

  it('reports a failed lookup as an error, not as a missing file', async () => {
    unregister.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: (event) =>
          getQuery(event).ids
            ? Promise.reject(createError({ statusCode: 500, statusMessage: 'down' }))
            : { items: [], total: 0 },
      }),
    )
    const wrapper = await mountSuspended(MediaLibrary, {
      props: { title: 'Media' },
      route: '/?file=img1',
      attachTo: document.body,
    })
    onTestFinished(() => wrapper.unmount())

    await vi.waitFor(() => expect(useToast().items.at(-1)).toMatchObject({ type: 'error' }))
    expect(messageOf(useToast().items.at(-1)?.message ?? '')).toContain('The file could not be opened')
    expect(messageOf(useToast().items.at(-1)?.message ?? '')).not.toBe(en['field.media.notFound'])
    expect(document.body.querySelector('.media-viewer')).toBeNull()
  })
})
