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
  unregisterAll.push(
    registerEndpoint('/api/media/folders', { method: 'GET', handler: () => [{ folder: 'team', count: 2 }] }),
  )
  unregisterAll.push(registerEndpoint('/api/media', { method: 'GET', handler: () => ({ items: [], total: 0 }) }))
  unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

function folderEntry(name: string, children?: unknown[]) {
  let read = false
  const file = {
    isFile: true,
    isDirectory: false,
    name: 'note.txt',
    file: (ok: (f: File) => void) => {
      ok(new File(['x'], 'note.txt', { type: 'text/plain' }))
    },
  }
  const readEntries = (ok: (batch: unknown[]) => void) => {
    const batch = read ? [] : (children ?? [file])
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
    const lines = Array.from(document.body.querySelectorAll('[data-test="upload-existing-folders"] li')).map(
      (li) => li.textContent ?? '',
    )
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('team')
  })

  async function mountWithFailingFolders(status: number, code: string) {
    unregisterAll.push(
      registerEndpoint('/api/media/folders', {
        method: 'POST',
        handler: (event) => {
          setResponseStatus(event, status)
          return { error: 'boom', code }
        },
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/media', { method: 'POST', handler: () => ({ id: 'f1', filename: 'note.txt' }) }),
    )
    const wrapper = await mountSuspended(MediaLibrary, { attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-team"]').exists()).toBe(true))
    return wrapper
  }

  async function drop(
    wrapper: Awaited<ReturnType<typeof mountWithFailingFolders>>,
    entries: ReturnType<typeof folderEntry>[],
  ) {
    const items = entries.map((entry) => ({ webkitGetAsEntry: () => entry }))
    await wrapper.trigger('drop', { dataTransfer: { types: ['Files'], items, files: [] } })
  }

  const dialog = () => document.body.querySelector('.ui-dialog__content')
  const dialogButton = (label: string) =>
    Array.from(dialog()?.querySelectorAll('button') ?? []).find((button) => button.textContent?.trim() === label)
  const grouped = (names: string) => `${names}: ${en['media.folderCreateFailed']}`

  it('offers the other files and says once, above them, which empty folders could not be created', async () => {
    const wrapper = await mountWithFailingFolders(500, 'INTERNAL')

    await drop(wrapper, [folderEntry('hollow', []), folderEntry('void', []), folderEntry('fresh')])

    await vi.waitFor(() => expect(dialog()?.textContent).toContain('note.txt'))
    const alert = dialog()?.querySelector('.ui-alert--error')
    expect(alert?.textContent).toContain(grouped('“hollow”, “void”'))
    expect(alert?.textContent?.split(en['media.folderCreateFailed'])).toHaveLength(2)
    expect(alert?.querySelectorAll('.ui-message-lines__part')).toHaveLength(1)
    const list = dialog()?.querySelector('.media-upload__list')
    expect(alert && list && alert.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(wrapper.find('.media-library__main .ui-alert').exists()).toBe(false)
  })

  it('names three folders and counts the rest', async () => {
    const wrapper = await mountWithFailingFolders(500, 'INTERNAL')

    await drop(
      wrapper,
      ['a', 'b', 'c', 'd'].map((name) => folderEntry(name, [])),
    )

    await vi.waitFor(() => expect(wrapper.find('[data-test="media-folder-failure"]').exists()).toBe(true))
    expect(wrapper.get('[data-test="media-folder-failure"]').text()).toContain(
      grouped(en['list.outcomeMore'].replace('{names}', '“a”, “b”, “c”').replace('{n}', '1')),
    )
  })

  it('shows the failure on the page, where it can be dismissed, when nothing is left to upload', async () => {
    const wrapper = await mountWithFailingFolders(500, 'INTERNAL')

    await drop(wrapper, [folderEntry('hollow', [])])

    await vi.waitFor(() => expect(wrapper.find('[data-test="media-folder-failure"]').exists()).toBe(true))
    expect(dialog()).toBeNull()
    await wrapper.get('[data-test="media-folder-failure"] button[aria-label="Dismiss"]').trigger('click')
    expect(wrapper.find('[data-test="media-folder-failure"]').exists()).toBe(false)
  })

  it('moves the failure to the page when the upload is cancelled', async () => {
    const wrapper = await mountWithFailingFolders(500, 'INTERNAL')
    await drop(wrapper, [folderEntry('hollow', []), folderEntry('fresh')])
    await vi.waitFor(() => expect(dialogButton(en['common.cancel'])).toBeDefined())

    dialogButton(en['common.cancel'])?.click()

    await vi.waitFor(() => expect(wrapper.find('[data-test="media-folder-failure"]').exists()).toBe(true))
  })

  it('leaves nothing behind on the page once the upload is confirmed', async () => {
    const wrapper = await mountWithFailingFolders(500, 'INTERNAL')
    await drop(wrapper, [folderEntry('hollow', []), folderEntry('fresh')])
    await vi.waitFor(() => expect(dialogButton(en['media.upload.confirmOne'])).toBeDefined())

    dialogButton(en['media.upload.confirmOne'])?.click()

    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(wrapper.find('[data-test="media-folder-failure"]').exists()).toBe(false)
  })

  it('shows a folder that already exists as a warning in the dialog', async () => {
    const wrapper = await mountWithFailingFolders(409, 'CONFLICT')

    await drop(wrapper, [folderEntry('hollow', []), folderEntry('fresh')])

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('.ui-alert--warning')?.textContent).toContain(
        `“hollow”: ${en['media.folderConflict']}`,
      ),
    )
    expect(dialog()?.querySelector('.ui-alert--error')).toBeNull()
  })
})
