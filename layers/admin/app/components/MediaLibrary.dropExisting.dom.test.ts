import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed } from 'vue'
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
    uploadMedia: { method: 'POST', path: '/media' },
    createMediaFolder: { method: 'POST', path: '/media/folders' },
  },
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const unregisterAll: (() => void)[] = []

beforeEach(async () => {
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(registerEndpoint('/api/media/folders', { method: 'GET', handler: () => [{ folder: 'team', count: 2 }] }))
  unregisterAll.push(registerEndpoint('/api/media', { method: 'GET', handler: () => ({ items: [], total: 0 }) }))
  unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

function folderEntry(name: string) {
  let read = false
  const file = { isFile: true, isDirectory: false, name: 'note.txt', file: (ok: (f: File) => void) => { ok(new File(['x'], 'note.txt', { type: 'text/plain' })) } }
  const readEntries = (ok: (batch: unknown[]) => void) => {
    const batch = read ? [] : [file]
    read = true
    ok(batch)
  }
  return { isFile: false, isDirectory: true, name, createReader: () => ({ readEntries }) }
}

describe('MediaLibrary, a dropped folder', () => {
  it('is announced as going into the folder of the same name when the library has one, and not when it is new', async () => {
    const wrapper = await mountSuspended(MediaLibrary, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-team"]').exists()).toBe(true))

    const items = ['team', 'fresh'].map((name) => ({ webkitGetAsEntry: () => folderEntry(name) }))
    await wrapper.trigger('drop', { dataTransfer: { types: ['Files'], items, files: [] } })

    await vi.waitFor(() => expect(document.body.querySelector('[data-test="upload-existing-folders"]')).not.toBeNull())
    const lines = Array.from(document.body.querySelectorAll('[data-test="upload-existing-folders"] li')).map((li) => li.textContent ?? '')
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('team')
  })
})
