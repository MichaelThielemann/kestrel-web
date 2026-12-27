import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { createError, getQuery, readBody, setResponseStatus, type H3Event } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { computed, defineComponent, h, nextTick } from 'vue'
import type { VueWrapper } from '@vue/test-utils'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, MediaItem, MediaTrashItem } from '#kestrel-admin/types/api'
import MediaLibrary from './MediaLibrary.vue'
import MediaTrash from './MediaTrash.vue'
import { serveReadablePages } from '../utils/__fixtures__/readable-pages'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useToast } from '#kestrel-admin/composables/useToast'

const trashCapabilities: AdminSchema['capabilities'] = {
  listMediaFolders: { method: 'GET', path: '/media/folders' },
  listMedia: { method: 'GET', path: '/media' },
  deleteMedia: { method: 'DELETE', path: '/media/:id' },
  deleteMediaFolder: { method: 'DELETE', path: '/media/folders/*path' },
  trashMedia: { method: 'POST', path: '/media/trash' },
  trashMediaFolder: { method: 'POST', path: '/media/trash/folders/*path' },
  restoreMedia: { method: 'POST', path: '/media/trash/restore' },
  listMediaTrash: { method: 'GET', path: '/media/trash' },
}
const schema: AdminSchema = {
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: [],
  capabilities: { ...trashCapabilities },
  mediaTrash: true,
}
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

function media(id: string, filename: string, folder = ''): MediaItem {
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

const text = (key: keyof typeof en, params: Record<string, string | number> = {}) =>
  Object.entries(params).reduce<string>((s, [k, v]) => s.replace(`{${k}}`, String(v)), en[key])

interface Answer {
  ids: string[]
  unchanged?: string[]
  skipped?: { id: string; reason: string }[]
}

const unregisterAll: (() => void)[] = []
const posted: { path: string; body: unknown }[] = []
const deleted: string[] = []
let files: MediaItem[] = []
let folders: string[] = []
let trashed = new Set<string>()
let trashAnswer: (ids: string[]) => Answer = (ids) => ({ ids })
let restoreAnswer: (ids: string[]) => Answer = (ids) => ({ ids })
let failFolders = false
let gate: Promise<void> | null = null
let trashGate: Promise<void> | null = null
let readGate: Promise<void> | null = null
let failReads = false

const live = () => files.filter((f) => !trashed.has(f.id) && !deleted.includes(f.id))

function serve() {
  unregisterAll.push(
    registerEndpoint('/api/media/folders', {
      method: 'GET',
      handler: () => {
        if (failFolders && trashed.size) throw createError({ statusCode: 503, statusMessage: 'unavailable' })
        return folders.map((folder) => ({ folder, count: live().filter((f) => f.folder === folder).length }))
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/media', {
      method: 'GET',
      handler: async (event) => {
        const query = getQuery(event)
        if (query.recursive && readGate) await readGate
        if (query.recursive && failReads) throw createError({ statusCode: 503, statusMessage: 'unavailable' })
        const folder = typeof query.folder === 'string' ? query.folder : ''
        const all = query.recursive
          ? live().filter((f) => f.folder === folder || f.folder.startsWith(`${folder}/`))
          : live().filter((f) => f.folder === folder)
        const offset = Number(query.offset ?? 0)
        const limit = Number(query.limit ?? 25)
        return { items: all.slice(offset, offset + limit), total: all.length }
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/media/trash', {
      method: 'GET',
      handler: () => {
        const items = files
          .filter((f) => trashed.has(f.id))
          .map((f): MediaTrashItem => ({ ...f, path: null, trashedAt: 1, expiresAt: 2 }))
        return { items, total: items.length }
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/media/trash', {
      method: 'POST',
      handler: async (event) => {
        const body = boundaryCast<{ ids: string[] }>(await readBody(event), 'json')
        posted.push({ path: '/media/trash', body })
        if (trashGate) await trashGate
        const answer = trashAnswer(body.ids)
        for (const id of answer.ids) trashed.add(id)
        return { skipped: [], unchanged: [], trashVersions: {}, ...answer }
      },
    }),
  )
  unregisterAll.push(
    registerEndpoint('/api/media/trash/restore', {
      method: 'POST',
      handler: async (event) => {
        const body = boundaryCast<{ ids: string[] }>(await readBody(event), 'json')
        posted.push({ path: '/media/trash/restore', body })
        const answer = restoreAnswer(body.ids)
        for (const id of answer.ids) trashed.delete(id)
        return { skipped: [], renamed: [], unchanged: [], trashVersions: {}, ...answer }
      },
    }),
  )
}

function serveFolderTrash(path: string, answer: () => Answer) {
  unregisterAll.push(
    registerEndpoint(`/api/media/trash/folders/${path}`, {
      method: 'POST',
      handler: () => {
        posted.push({ path: `/media/trash/folders/${path}`, body: null })
        const result = answer()
        for (const id of result.ids) trashed.add(id)
        folders = folders.filter((f) => f !== path && !f.startsWith(`${path}/`))
        return { path, unchanged: [], trashVersions: {}, ...result }
      },
    }),
  )
}

const guarded = (referrers: Record<string, unknown[]>) => ({
  referrers,
  refusals: Object.fromEntries(
    Object.keys(referrers).map((id) => [
      id,
      [{ reason: 'reference', step: 'references.guard:media', type: 'pages', id: 'p1' }],
    ]),
  ),
})

function refused(event: H3Event, id: string, page: string) {
  setResponseStatus(event, 409)
  return {
    error: `media/${id} is referenced`,
    code: 'CONFLICT',
    retryable: false,
    details: { referrers: [{ type: 'pages', id: page, fields: ['hero'] }] },
  }
}

function serveDelete(id: string) {
  unregisterAll.push(
    registerEndpoint(`/api/media/${id}`, {
      method: 'DELETE',
      handler: async () => {
        deleted.push(id)
        if (gate) await gate
        return {}
      },
    }),
  )
}

beforeEach(async () => {
  posted.length = 0
  deleted.length = 0
  trashed = new Set()
  files = []
  folders = []
  failFolders = false
  gate = null
  trashGate = null
  readGate = null
  failReads = false
  trashAnswer = (ids) => ({ ids })
  restoreAnswer = (ids) => ({ ids })
  useToast().clear()
  schema.capabilities = { ...trashCapabilities }
  schema.features = []
  schema.mediaTrash = true
  unregisterAll.push(registerEndpoint('/api/admin/schema', { method: 'GET', handler: () => schema }))
  unregisterAll.push(registerEndpoint('/api/limits', { method: 'GET', handler: () => ({ maxUploadBytes: null }) }))
  serve()
  await useSchema().load()
})

afterEach(() => {
  unregisterAll.splice(0).forEach((unregister) => unregister())
})

async function mountLibrary(props: Record<string, unknown> = {}, route?: string) {
  const wrapper = await mountSuspended(MediaLibrary, { props, attachTo: document.body, ...(route ? { route } : {}) })
  onTestFinished(() => wrapper.unmount())
  return wrapper
}

async function mountInHost(props: Record<string, unknown>) {
  const Host = defineComponent({
    setup: () => () => h('div', { class: 'test-host', tabindex: -1 }, [h(MediaLibrary, props)]),
  })
  const outer = await mountSuspended(Host, { attachTo: document.body })
  onTestFinished(() => outer.unmount())
  return {
    wrapper: outer.getComponent(MediaLibrary),
    host: boundaryCast<HTMLElement>(outer.get('.test-host').element, 'dom'),
  }
}

async function select(wrapper: VueWrapper, name: string) {
  const box = wrapper
    .findAll<HTMLInputElement>('input[type="checkbox"]')
    .find((b) => b.attributes('aria-label') === text('media.selection.selectItem', { name }))
  if (!box) throw new Error(`expected a checkbox for ${name}`)
  await box.setValue(true)
}

const barButton = (wrapper: Pick<VueWrapper, 'findAll'>, label: string) =>
  wrapper
    .findAll('[data-test="media-selection-bar"] button')
    .find((b) => b.text() === label || b.attributes('aria-label') === label)
const dialog = () => document.body.querySelector('.ui-dialog__content')
const dialogButton = (label: string) =>
  Array.from(document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button')).find(
    (b) => b.textContent?.trim() === label,
  )
const toast = (message: string) => useToast().items.find((item) => item.message === message)

async function key(el: Element, init: KeyboardEventInit) {
  el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))
  await nextTick()
}

describe('MediaLibrary undo after a move to the trash', () => {
  it('brings back only what the move put in the trash, not what was there already', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    trashAnswer = (ids) => ({ ids, unchanged: ['f2'] })
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await select(wrapper, 'b.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(toast(text('media.trash.movedPlural', { n: 2 }))?.action).toBeDefined())

    void toast(text('media.trash.movedPlural', { n: 2 }))?.action?.run()
    await vi.waitFor(() => expect(posted.at(-1)).toEqual({ path: '/media/trash/restore', body: { ids: ['f1'] } }))
  })

  it('offers no undo when everything was in the trash already, and removes an empty folder without claiming it moved', async () => {
    files = [media('f1', 'a.jpg')]
    folders = ['drafts']
    trashAnswer = (ids) => ({ ids, unchanged: ids })
    serveFolderTrash('drafts', () => ({ ids: [] }))
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'drafts')
    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    const message = text('media.trash.summary', { moved: en['media.trash.moved'], emptied: en['media.trash.emptied'] })
    await vi.waitFor(() => expect(toast(message)).toBeDefined())
    expect(toast(message)?.action).toBeUndefined()
  })

  it('says how many files in the folders go to the trash with them, in the dialog and after the move', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg', 'docs'), media('f3', 'c.jpg', 'docs')]
    folders = ['docs']
    schema.features = ['references']
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: () => guarded({ f3: [{ type: 'pages', fields: ['hero'], id: 'p1' }] }),
      }),
    )
    serveFolderTrash('docs', () => ({ ids: ['f2', 'f3'] }))
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'docs')
    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.textContent).toContain('The contents of the folder go to the trash with it (2\u00a0files).'),
    )
    dialogButton('Delete 1 file and 1 folder')?.click()
    await vi.waitFor(() =>
      expect(toast('2 items moved to the trash, along with 2 files from folders')?.action).toBeDefined(),
    )
  })

  it('calls a folder a folder after its move to the trash, and its files files when they come back', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg', 'docs'), media('f3', 'c.jpg', 'docs')]
    folders = ['docs']
    serveFolderTrash('docs', () => ({ ids: ['f2', 'f3'] }))
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-docs"]').exists()).toBe(true))

    await select(wrapper, 'docs')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    const undo = await vi.waitFor(() => {
      const action = toast('1 folder moved to the trash, along with 2 files inside')?.action
      if (!action) throw new Error('no undo')
      return action
    })
    void undo.run()
    await vi.waitFor(() => expect(toast('2 files restored')).toBeDefined())
  })

  it('reloads the trash view mounted after the library when the toast is undone there', async () => {
    files = [media('f1', 'a.jpg')]
    const library = await mountLibrary()
    await vi.waitFor(() => expect(library.find('[data-test="file-f1"]').exists()).toBe(true))
    await select(library, 'a.jpg')
    await barButton(library, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(toast(en['media.trash.moved'])?.action).toBeDefined())
    library.unmount()

    const trashView = await mountSuspended(MediaTrash, { attachTo: document.body })
    onTestFinished(() => trashView.unmount())
    await vi.waitFor(() => expect(trashView.findAll('tbody tr')).toHaveLength(1))

    void toast(en['media.trash.moved'])?.action?.run()
    await vi.waitFor(() => expect(trashView.findAll('tbody tr')).toHaveLength(0))
  })

  it('names what the undo could not bring back by file name and claims no success for nothing', async () => {
    files = [media('f1', 'a.jpg')]
    restoreAnswer = () => ({ ids: [], skipped: [{ id: 'f1', reason: 'not_found' }] })
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(toast(en['media.trash.moved'])?.action).toBeDefined())

    void toast(en['media.trash.moved'])?.action?.run()

    const skipped = text('media.trash.notRestored', { names: `a.jpg (${en['media.trash.reason.notFound']})` })
    await vi.waitFor(() => expect(toast(skipped)).toBeDefined())
    expect(useToast().items.some((item) => item.type === 'success' && item.message !== en['media.trash.moved'])).toBe(
      false,
    )
  })

  it('still offers the undo and forgets the picks when the reload after the move fails', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    failFolders = true
    const wrapper = await mountLibrary({ pick: true, multiple: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('[data-test="media-undo"]').exists()).toBe(true))
    expect(wrapper.get('.media-pick-bar').text()).toContain(text('selection.countPlural', { n: 0 }))
  })
})

describe('MediaLibrary undo inside the picker', () => {
  it('shows the undo in the picker instead of a toast, and undoes through its button', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    const wrapper = await mountLibrary({ pick: true, multiple: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(false))

    expect(useToast().items).toEqual([])
    const notice = wrapper.get('.media-undo')
    expect(notice.get('[role="status"]').text()).toBe(en['media.trash.moved'])
    await notice.get('[data-test="media-undo"]').trigger('click')

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    expect(posted.at(-1)).toEqual({ path: '/media/trash/restore', body: { ids: ['f1'] } })
    expect(wrapper.get('.media-undo [role="status"]').text()).toBe(en['media.trash.restored'])
    expect(useToast().items).toEqual([])
  })
})

describe('MediaLibrary focus after a removal', () => {
  it('moves focus to the next tile after Delete on a tile sends it to the trash without a dialog', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg'), media('f3', 'c.jpg')]
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f3"]').exists()).toBe(true))

    const tile = boundaryCast<HTMLElement>(wrapper.get('[data-test="file-f2"]').element, 'dom')
    tile.focus()
    await key(tile, { key: 'Delete' })

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(false))
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('[data-test="file-f3"]').element))
  })

  it('moves focus into the listing after the bar trashes the selection and leaves', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    const button = barButton(wrapper, en['media.selection.delete'])
    boundaryCast<HTMLElement>(button?.element, 'dom').focus()
    await button?.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('[data-test="media-selection-bar"]').exists()).toBe(false))
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('[data-test="file-f2"]').element))
  })

  it('focuses the restored tile after an undo from the picker', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    const wrapper = await mountLibrary({ pick: true, multiple: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-undo"]').exists()).toBe(true))

    const undo = boundaryCast<HTMLElement>(wrapper.get('[data-test="media-undo"]').element, 'dom')
    undo.focus()
    undo.click()

    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('[data-test="file-f1"]').element))
  })

  it('focuses the restored tile after an undo from the picker when focus fell to a container of the library', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    const { wrapper, host } = await mountInHost({ pick: true, multiple: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="media-undo"]').exists()).toBe(true))

    boundaryCast<HTMLElement>(wrapper.get('[data-test="media-undo"]').element, 'dom').click()
    host.focus()

    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('[data-test="file-f1"]').element))
  })

  it('puts focus back on the listing after a move in the picker when focus fell to a container of the library', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg'), media('f3', 'c.jpg')]
    const { wrapper, host } = await mountInHost({ pick: true, multiple: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f3"]').exists()).toBe(true))
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await wrapper.get('[data-test="file-f2"]').trigger('click')
    boundaryCast<HTMLElement>(wrapper.get('[data-test="file-f3"]').element, 'dom').focus()

    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    host.focus()

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(false))
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('[data-test="file-f3"]').element))
  })

  it('focuses the restored tile after the undo in the toast, wherever focus went meanwhile', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))
    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(toast(en['media.trash.moved'])?.action).toBeDefined())

    boundaryCast<HTMLElement>(wrapper.get('[data-test="media-trash-entry"]').element, 'dom').focus()
    void toast(en['media.trash.moved'])?.action?.run()

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('[data-test="file-f1"]').element))
  })
})

describe('MediaLibrary multi-pick during a removal', () => {
  const useSelected = (wrapper: VueWrapper) =>
    wrapper.findAll('.media-pick-bar button').find((b) => b.text() === en['media.useSelected'])

  it('keeps "Use" disabled while the picks move to the trash, so none of them is confirmed', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    let release = () => {}
    trashGate = new Promise((resolve) => {
      release = resolve
    })
    const wrapper = await mountLibrary({ pick: true, multiple: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    await wrapper.get('[data-test="file-f2"]').trigger('click')

    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(posted.some((p) => p.path === '/media/trash')).toBe(true))
    expect(useSelected(wrapper)?.attributes('disabled')).toBeDefined()
    await useSelected(wrapper)?.trigger('click')

    release()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(false))
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })
})

describe('MediaLibrary final delete without the trash', () => {
  beforeEach(() => {
    schema.capabilities = {
      listMediaFolders: trashCapabilities.listMediaFolders!,
      listMedia: trashCapabilities.listMedia!,
      deleteMedia: trashCapabilities.deleteMedia!,
      deleteMediaFolder: trashCapabilities.deleteMediaFolder!,
    }
    delete schema.mediaTrash
  })

  it('keeps the in-use warning of the current dialog when the check of an earlier one answers late', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    schema.features = ['references']
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    let releaseFirst = () => {}
    const first = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })
    let firstAnswered = false
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: async (event) => {
          const ids = String(getQuery(event).ids)
          if (ids === 'f1') {
            await first
            firstAnswered = true
            return { referrers: {} }
          }
          return { referrers: { f2: [{ type: 'pages', fields: ['hero'], id: 'p1' }] } }
        },
      }),
    )
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    dialogButton(en['common.cancel'])?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())

    await wrapper
      .findAll<HTMLInputElement>('input[type="checkbox"]')
      .find((b) => b.attributes('aria-label') === text('media.selection.selectItem', { name: 'a.jpg' }))
      ?.setValue(false)
    await select(wrapper, 'b.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() =>
      expect(
        dialog()?.querySelector('.media-removal-list__used')?.closest('.media-removal-list__row')?.textContent,
      ).toContain('b.jpg'),
    )

    releaseFirst()
    await vi.waitFor(() => expect(firstAnswered).toBe(true))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(
      dialog()?.querySelector('.media-removal-list__used')?.closest('.media-removal-list__row')?.textContent,
    ).toContain('b.jpg')
  })

  it('does not delete while the use of the file is still being checked', async () => {
    files = [media('f1', 'a.jpg')]
    schema.features = ['references']
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: async () => {
          await held
          return { referrers: {}, refusals: { f1: [] } }
        },
      }),
    )
    serveDelete('f1')
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    const confirm = () => dialog()?.querySelector<HTMLButtonElement>('[data-test="remove-confirm"]')
    await vi.waitFor(() => expect(confirm()).toBeTruthy())

    expect(confirm()?.disabled).toBe(true)
    confirm()?.click()
    expect(deleted).toEqual([])
    release()
    await vi.waitFor(() => expect(confirm()?.disabled).toBe(false))
  })

  it('titles the dialog as not deleted and offers no delete when every selected file is in use', async () => {
    onTestFinished(serveReadablePages(schema, 'p1', 'p2'))
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    schema.features = ['references']
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: () =>
          guarded({
            f1: [{ type: 'pages', fields: ['hero'], id: 'p1' }],
            f2: [
              { type: 'pages', fields: ['hero'], id: 'p1' },
              { type: 'pages', fields: ['body'], id: 'p2' },
            ],
          }),
      }),
    )
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await select(wrapper, 'b.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('.ui-alert')?.textContent).toContain(
        text('media.remove.allInUsePlural', { n: 2 }),
      ),
    )
    expect(dialog()?.querySelectorAll('.media-removal-list__row')).toHaveLength(2)
    expect(dialog()?.querySelectorAll('.media-removal-list__used a')).toHaveLength(3)
    expect(dialog()?.querySelector('[data-test="remove-confirm"]')).toBeNull()
    expect(dialog()?.querySelector('.ui-dialog__title')?.textContent).toBe(en['media.remove.title.blocked'])
    expect(deleted).toEqual([])
  })

  it('deletes only the unused files of a mixed selection and names their number on the button', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg'), media('f3', 'c.jpg')]
    schema.features = ['references']
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: () => ({
          referrers: { f2: [{ type: 'pages', fields: ['hero'], id: 'p1' }] },
          refusals: {
            f1: [],
            f2: [{ reason: 'reference', step: 'references.guard:media', type: 'pages', id: 'p1' }],
            f3: [],
          },
        }),
      }),
    )
    for (const id of ['f1', 'f2', 'f3']) serveDelete(id)
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f3"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await select(wrapper, 'b.jpg')
    await select(wrapper, 'c.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    const label = text('media.remove.confirm.deleteUnusedPlural', { n: 2 })
    await vi.waitFor(() => expect(dialogButton(label)).toBeDefined())
    expect(dialog()?.querySelector('.ui-alert')?.textContent).toContain(text('media.remove.someInUseOne', { total: 3 }))
    expect(dialog()?.querySelector('.media-removal-list__row')?.textContent).toContain('b.jpg')
    dialogButton(label)?.click()

    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(deleted.toSorted()).toEqual(['f1', 'f3'])
  })

  it('deletes a used file and a folder with one, each with the number of entries the dialog counted', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg', 'docs'), media('f3', 'c.jpg', 'docs')]
    folders = ['docs']
    schema.features = ['references']
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    const consent = [
      { reason: 'reference', step: 'references.guard:media', type: 'pages', id: 'p1', consent: 'breakReferences' },
    ]
    const by = (id: string) => ({ type: 'pages', fields: ['hero'], id })
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: () => ({
          referrers: { f1: [by('p1')], f2: [by('p1')], f3: [by('p1'), by('p2')] },
          refusals: { f1: consent, f2: consent, f3: consent },
          total: { f1: 4, f2: 2, f3: 3 },
          hidden: { f1: 3, f2: 1, f3: 1 },
        }),
      }),
    )
    const sent: Record<string, unknown> = {}
    for (const path of ['media/f1', 'media/folders/docs']) {
      unregisterAll.push(
        registerEndpoint(`/api/${path}`, {
          method: 'DELETE',
          handler: (event) => {
            sent[path] = getQuery(event)
            return { path }
          },
        }),
      )
    }
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await select(wrapper, 'a.jpg')
    await select(wrapper, 'docs')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.leavesSitePlural']))
    await vi.waitFor(() =>
      expect(
        dialog()?.querySelector<HTMLElement>(
          '.media-remove__recursive [role="checkbox"], .media-remove__recursive input',
        ),
      ).toBeTruthy(),
    )
    dialog()
      ?.querySelector<HTMLElement>('.media-remove__recursive [role="checkbox"], .media-remove__recursive input')
      ?.click()
    dialog()?.querySelector<HTMLElement>('[data-test="remove-confirm"]')?.click()

    await vi.waitFor(() =>
      expect(sent).toEqual({
        'media/f1': { breakReferences: '4' },
        'media/folders/docs': { recursive: 'true', breakReferences: '3' },
      }),
    )
  })

  it('shows how many entries the server counts for a folder it refused, and sends that number once it was seen', async () => {
    files = [media('f1', 'a.jpg', 'docs')]
    folders = ['docs']
    schema.features = ['references']
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: () => ({ referrers: {}, refusals: { f1: [] }, total: {}, hidden: {} }),
      }),
    )
    const sent: unknown[] = []
    unregisterAll.push(
      registerEndpoint('/api/media/folders/docs', {
        method: 'DELETE',
        handler: (event) => {
          const query = getQuery(event)
          sent.push(query)
          if (query.breakReferences === '2') return { path: 'docs' }
          setResponseStatus(event, 409)
          return {
            error: 'media folder docs is referenced',
            code: 'CONFLICT',
            retryable: false,
            details: { reason: 'referenced', consent: 'breakReferences', total: 2, hidden: 2, referrers: [] },
          }
        },
      }),
    )
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.text()).toContain('docs'))
    await select(wrapper, 'docs')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    const tick = () =>
      dialog()?.querySelector<HTMLElement>('.media-remove__recursive [role="checkbox"], .media-remove__recursive input')
    const confirm = () => dialog()?.querySelector<HTMLButtonElement>('[data-test="remove-confirm"]')
    await vi.waitFor(() => expect(tick()).toBeTruthy())
    tick()?.click()
    await vi.waitFor(() => expect(confirm()?.disabled).toBe(false))
    confirm()?.click()

    await vi.waitFor(() => expect(dialogButton('Delete 1 folder anyway')).toBeDefined())
    dialogButton('Delete 1 folder anyway')?.click()
    await vi.waitFor(() => expect(tick()).toBeTruthy())
    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.folderInUse']))
    expect(dialog()?.textContent).toContain(text('error.referenced_other', { n: 2 }))
    tick()?.click()
    await vi.waitFor(() => expect(confirm()?.disabled).toBe(false))
    confirm()?.click()

    await vi.waitFor(() => expect(sent).toEqual([{ recursive: 'true' }, { recursive: 'true', breakReferences: '2' }]))
  })

  it('reports a refusal after a passed check as kept with its pages, without status code or error id', async () => {
    onTestFinished(serveReadablePages(schema, 'p1', 'p2'))
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    unregisterAll.push(
      registerEndpoint('/api/media/f1', {
        method: 'DELETE',
        handler: (event) => refused(event, 'f1', 'p1'),
      }),
    )
    unregisterAll.push(
      registerEndpoint('/api/media/f2', {
        method: 'DELETE',
        handler: (event) => refused(event, 'f2', 'p2'),
      }),
    )
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    await select(wrapper, 'a.jpg')
    await select(wrapper, 'b.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    const label = text('media.remove.confirm.purge', { what: text('media.remove.filesPlural', { n: 2 }) })
    await vi.waitFor(() => expect(dialogButton(label)).toBeDefined())
    dialogButton(label)?.click()

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.title.none']))
    const rows = Array.from(dialog()?.querySelectorAll('.media-removal-list__row') ?? [])
    expect(rows).toHaveLength(2)
    expect(rows[0]?.textContent).toContain('a.jpg')
    expect(rows[0]?.querySelector('.media-removal-list__used a')?.getAttribute('href')).toBe('/admin/pages/p1')
    expect(rows[1]?.querySelector('.media-removal-list__used a')?.getAttribute('href')).toBe('/admin/pages/p2')
    expect(dialog()?.textContent).toContain(en['media.remove.inUseStatus'])
    expect(dialog()?.textContent).not.toContain('HTTP')
    expect(dialog()?.querySelector('button[aria-label]:not([data-test])')).toBeNull()
    expect(dialog()?.querySelector('.ui-alert--error')).toBeNull()
  })

  it('stops after the request under way when Stop is pressed, and keeps the dialog to say so', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg'), media('f3', 'c.jpg')]
    for (const f of files) serveDelete(f.id)
    let release = () => {}
    gate = new Promise((resolve) => {
      release = resolve
    })
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f3"]').exists()).toBe(true))

    for (const name of ['a.jpg', 'b.jpg', 'c.jpg']) await select(wrapper, name)
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    dialogButton(text('media.remove.confirm.purge', { what: text('media.remove.filesPlural', { n: 3 }) }))?.click()
    await vi.waitFor(() => expect(deleted).toEqual(['f1']))

    dialogButton(en['media.remove.stop'])?.click()
    release()

    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['media.remove.cancelled']))
    expect(deleted).toEqual(['f1'])
    const rows = Array.from(dialog()?.querySelectorAll('.media-removal-list__row') ?? []).map(
      (row) => row.textContent ?? '',
    )
    expect(rows).toHaveLength(2)
    expect(rows.join(' ')).toContain('c.jpg')
    expect(rows.join(' ')).toContain(en['media.remove.notReached'])
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(false))
    expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true)
  })

  it('titles a folder with a file the server would refuse as not deleted, offers only closing, and names the pages', async () => {
    onTestFinished(serveReadablePages(schema, 'p1', 'p2'))
    files = [media('f1', 'a.jpg', 'docs'), media('f2', 'b.jpg', 'docs')]
    folders = ['docs']
    schema.features = ['references']
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: () => guarded({ f1: [{ type: 'pages', fields: ['hero'], id: 'p1' }] }),
      }),
    )
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-docs"]').exists()).toBe(true))

    await select(wrapper, 'docs')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('.ui-alert')?.textContent).toContain(en['media.remove.allInUseItems']),
    )
    const rows = Array.from(dialog()?.querySelectorAll('.media-removal-list__row') ?? [])
    expect(rows).toHaveLength(1)
    expect(rows[0]?.textContent).toContain('docs')
    expect(rows[0]?.textContent).toContain(text('media.remove.filesPlural', { n: 2 }))
    expect(rows[0]?.querySelector('.media-removal-list__used a')?.getAttribute('href')).toBe('/admin/pages/p1')
    expect(dialog()?.querySelector('[data-test="remove-confirm"]')).toBeNull()
    expect(dialog()?.querySelector('.ui-dialog__title')?.textContent).toBe(
      en['media.remove.title.blockedNamed'].replace('{name}', 'docs'),
    )
    expect(
      Array.from(dialog()?.querySelectorAll('.ui-dialog__footer button') ?? []).map((b) => b.textContent?.trim()),
    ).toEqual([en['media.remove.close']])
    expect(dialog()?.textContent).not.toContain(en['media.deleteHint'])
    expect(dialog()?.querySelector('.media-remove__recursive')).toBeNull()
  })

  it('asks about the contents of the chosen folders, with their files once those are read, and leaves out a folder in use', async () => {
    files = [
      media('f1', 'a.jpg'),
      media('f2', 'b.jpg', 'docs'),
      media('f3', 'c.jpg', 'docs/old'),
      media('f4', 'd.jpg', 'press'),
    ]
    folders = ['docs', 'docs/old', 'press']
    schema.features = ['references']
    schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
    let answer = () => {}
    const answered = new Promise<void>((resolve) => {
      answer = resolve
    })
    unregisterAll.push(
      registerEndpoint('/api/admin/references/to/media', {
        method: 'GET',
        handler: async () => {
          await answered
          return guarded({ f4: [{ type: 'pages', fields: ['hero'], id: 'p1' }] })
        },
      }),
    )
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-press"]').exists()).toBe(true))

    await select(wrapper, 'docs')
    await select(wrapper, 'press')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    const label = () => dialog()?.querySelector('.media-remove__recursive')?.textContent?.trim()
    await vi.waitFor(() =>
      expect(label()).toBe('Also delete the contents of the 2 folders (counting\u00a0the\u00a0files…)'),
    )
    expect(dialog()?.querySelector('.media-removal-list')?.textContent).not.toMatch(/\d file/)
    answer()
    await vi.waitFor(() => expect(label()).toBe('Also delete the contents of the folder “docs” (2\u00a0files)'))
    expect(dialog()?.textContent).toContain('Without the tick, folders that are not empty stay.')
  })

  it('names no number of files it could not read', async () => {
    files = [media('f1', 'a.jpg', 'docs'), media('f2', 'b.jpg', 'docs')]
    folders = ['docs']
    let refusedReads = 0
    unregisterAll.push(
      registerEndpoint('/api/media', {
        method: 'GET',
        handler: (event) => {
          if (getQuery(event).recursive) {
            refusedReads += 1
            throw createError({ statusCode: 500, statusMessage: 'down' })
          }
          return { items: [], total: 0 }
        },
      }),
    )
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-docs"]').exists()).toBe(true))

    await select(wrapper, 'docs')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(refusedReads).toBeGreaterThan(0))
    await new Promise((resolve) => {
      setTimeout(resolve, 50)
    })
    expect(dialog()?.querySelector('.media-remove__recursive')?.textContent?.trim()).toBe(
      'Also delete the contents of the folder',
    )
    expect(dialog()?.querySelector('.media-removal-list')?.textContent).toContain('number unknown')
    expect(dialog()?.textContent).not.toMatch(/\d\sfile/)
    expect(dialog()?.querySelector('.ui-alert--warning')?.textContent).toContain(
      'The contents of the folder could not be read.',
    )
    expect(dialog()?.querySelector('.ui-alert--warning')?.textContent).toContain(en['reason.details.editor'])
  })

  describe('and folders whose contents change', () => {
    const sent: string[] = []
    const title = () => dialog()?.querySelector('.ui-dialog__title')?.textContent
    const confirmButton = () => dialog()?.querySelector<HTMLButtonElement>('[data-test="remove-confirm"]')
    const box = () => dialog()?.querySelector<HTMLInputElement>('.media-remove__recursive input')
    const label = () => dialog()?.querySelector('.media-remove__recursive')?.textContent?.trim()
    const ready = () =>
      vi.waitFor(() => {
        expect(confirmButton()?.disabled).toBe(false)
        expect(confirmButton()?.hasAttribute('aria-disabled')).toBe(false)
      })

    function serveFolderDelete(path: string, answer?: (event: H3Event) => unknown) {
      unregisterAll.push(
        registerEndpoint(`/api/media/folders/${path}`, {
          method: 'DELETE',
          handler: (event) => {
            sent.push(`${path}${getQuery(event).recursive ? ' recursive' : ''}`)
            return answer?.(event) ?? {}
          },
        }),
      )
    }

    function notEmpty(event: H3Event) {
      setResponseStatus(event, 409)
      return { error: 'the folder is not empty', code: 'CONFLICT', retryable: false, details: { reason: 'not-empty' } }
    }

    async function asked(names: string[], tick = true) {
      const wrapper = await mountLibrary()
      await vi.waitFor(() => expect(wrapper.find(`[data-test="folder-${folders[0]}"]`).exists()).toBe(true))
      for (const name of names) await select(wrapper, name)
      await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
      await vi.waitFor(() => expect(confirmButton()?.disabled).toBe(false))
      if (tick) {
        box()?.click()
        await ready()
      }
      return wrapper
    }

    beforeEach(() => {
      sent.length = 0
      files = [media('f1', 'a.jpg', 'docs')]
      folders = ['docs', 'empty']
      for (const path of folders) serveFolderDelete(path)
    })

    it('deletes nothing that was not counted, and asks again with the new number and without the tick', async () => {
      await asked(['docs', 'empty'])
      expect(label()).toBe('Also delete the contents of the folder “docs” (1\u00a0file)')
      files = [...files, media('f2', 'b.jpg', 'docs'), media('f3', 'c.jpg', 'docs'), media('f4', 'd.jpg', 'empty')]
      confirmButton()?.click()

      await vi.waitFor(() =>
        expect(dialog()?.textContent).toContain(
          'Nothing deleted. The contents of the folders have changed in the meantime.',
        ),
      )
      expect(dialog()?.querySelector('.ui-alert .fix-line')?.textContent).toContain(
        'Check the numbers, tick again and delete.',
      )
      expect(sent).toEqual([])
      expect(label()).toBe('Also delete the contents of the 2 folders (4\u00a0files)')
      expect(box()?.checked).toBe(false)
      await vi.waitFor(() =>
        expect(document.activeElement).toBe(dialog()?.querySelector('[data-test="remove-cancel"]')),
      )

      box()?.click()
      await ready()
      confirmButton()?.click()
      await vi.waitFor(() => expect(dialog()).toBeNull())
      expect(sent).toEqual(['docs recursive', 'empty recursive'])
    })

    it('suggests no tick when it asks again about contents that were to be kept', async () => {
      await asked(['docs', 'empty'], false)
      files = [...files, media('f4', 'd.jpg', 'empty')]
      confirmButton()?.click()

      await vi.waitFor(() =>
        expect(dialog()?.textContent).toContain(
          'Nothing deleted. The contents of the folders have changed in the meantime.',
        ),
      )
      const fix = dialog()?.querySelector('.ui-alert .fix-line')?.textContent
      expect(fix).toContain('Check the numbers and delete again.')
      expect(fix).not.toContain('tick')
      expect(box()?.checked).toBe(false)
      expect(sent).toEqual([])
    })

    it('waits for the files in the folders where the site looks up no use, and shows no number before', async () => {
      const wrapper = await mountLibrary()
      await vi.waitFor(() => expect(wrapper.find('[data-test="folder-docs"]').exists()).toBe(true))
      files = Array.from({ length: 14 }, (_, i) => media(`n${i}`, `n${i}.jpg`, 'docs'))
      let answer = () => {}
      readGate = new Promise((resolve) => {
        answer = resolve
      })
      await select(wrapper, 'docs')
      await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

      await vi.waitFor(() => expect(confirmButton()).toBeTruthy())
      expect(confirmButton()?.disabled).toBe(true)
      expect(dialog()?.textContent).toContain('Reading the contents of the folder…')
      expect(dialog()?.textContent).not.toMatch(/\d\sfile/)
      confirmButton()?.click()
      expect(sent).toEqual([])
      answer()
      await vi.waitFor(() => expect(label()).toBe('Also delete the contents of the folder (14\u00a0files)'))
      expect(confirmButton()?.disabled).toBe(false)
    })

    it('asks again where a folder was made in one that was empty', async () => {
      await asked(['empty'], false)
      folders = ['docs', 'empty', 'empty/new']
      confirmButton()?.click()

      await vi.waitFor(() =>
        expect(dialog()?.textContent).toContain('The contents of the folder have changed in the meantime.'),
      )
      expect(label()).toBe('Also delete the empty subfolders')
      expect(sent).toEqual([])
    })

    it('asks again where a page uses a file in the folder by now', async () => {
      onTestFinished(serveReadablePages(schema, 'p1', 'p2'))
      schema.features = ['references']
      schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
      let used = false
      unregisterAll.push(
        registerEndpoint('/api/admin/references/to/media', {
          method: 'GET',
          handler: () =>
            used
              ? guarded({ f1: [{ type: 'pages', fields: ['hero'], id: 'p1' }] })
              : { referrers: {}, refusals: { f1: [] } },
        }),
      )
      await asked(['docs'])
      used = true
      confirmButton()?.click()

      await vi.waitFor(() => expect(title()).toBe(en['media.remove.title.blockedNamed'].replace('{name}', 'docs')))
      expect(dialog()?.textContent).toContain('The contents of the folder have changed in the meantime.')
      expect(dialog()?.querySelector('.media-removal-list__used a')?.getAttribute('href')).toBe('/admin/pages/p1')
      expect(
        [...(dialog()?.querySelectorAll('.fix-line') ?? [])].map((line) =>
          line.textContent.includes(en['media.remove.inUse.fixPlural']),
        ),
      ).toEqual([true])
      expect(sent).toEqual([])
    })

    it('deletes nothing when the contents cannot be read again, says why and what to do, and goes on once they can', async () => {
      await asked(['docs'])
      failReads = true
      confirmButton()?.click()

      const alert = await vi.waitFor(() => {
        const found = dialog()?.querySelector('.ui-alert--error')
        if (!found) throw new Error('no error')
        return found
      })
      expect(alert.textContent).toContain('Nothing deleted. The contents of the folder could not be read.')
      expect(alert.querySelector('.fix-line')?.textContent?.trim()).toBeTruthy()
      expect(sent).toEqual([])
      expect(box()?.checked).toBe(true)
      expect(label()).toBe('Also delete the contents of the folder (1\u00a0file)')

      failReads = false
      confirmButton()?.click()
      await vi.waitFor(() => expect(dialog()).toBeNull())
      expect(sent).toEqual(['docs recursive'])
    })

    it('asks again with what it found where the contents were never read, even when their number is the one of the tree', async () => {
      failReads = true
      await asked(['docs'])
      failReads = false
      files = [media('other', 'other.jpg', 'docs')]
      confirmButton()?.click()

      await vi.waitFor(() =>
        expect(dialog()?.textContent).toContain('Nothing deleted. The contents of the folder could only be read now.'),
      )
      expect(label()).toBe('Also delete the contents of the folder (1\u00a0file)')
      expect(box()?.checked).toBe(false)
      expect(sent).toEqual([])
      box()?.click()
      await ready()
      confirmButton()?.click()
      await vi.waitFor(() => expect(dialog()).toBeNull())
      expect(sent).toEqual(['docs recursive'])
    })

    it('says of folders it could not read that their files may be in use, where the site looks that up', async () => {
      schema.features = ['references']
      schema.capabilities.mediaReferrersMany = { method: 'GET', path: '/admin/references/to/media' }
      failReads = true
      await asked(['docs'], false)
      const warning = dialog()?.querySelector('.ui-alert--warning')?.textContent
      expect(warning).toContain('The contents of the folder could not be read.')
      expect(warning).toContain('Whether these files are in use could not be checked.')
    })

    it('deletes nothing when the dialog is closed while the contents are read again', async () => {
      await asked(['docs'])
      let answer = () => {}
      readGate = new Promise((resolve) => {
        answer = resolve
      })
      confirmButton()?.click()
      await vi.waitFor(() => expect(confirmButton()?.getAttribute('aria-busy')).toBe('true'))
      expect(dialog()?.querySelector('.ui-live-status')?.textContent).toBe('Reading the contents of the folder…')
      expect(dialog()?.querySelector('.ui-alert--info')?.textContent).toContain('Reading the contents of the folder…')
      expect(label()).toBe('Also delete the contents of the folder (1\u00a0file)')
      dialogButton(en['common.cancel'])?.click()
      await vi.waitFor(() => expect(dialog()).toBeNull())
      answer()
      await new Promise((resolve) => {
        setTimeout(resolve, 50)
      })
      expect(sent).toEqual([])
    })

    it('goes on where the folders hold less than was counted', async () => {
      files = [...files, media('f2', 'b.jpg', 'docs')]
      await asked(['docs'])
      files = files.slice(0, 1)
      confirmButton()?.click()
      await vi.waitFor(() => expect(dialog()).toBeNull())
      expect(sent).toEqual(['docs recursive'])
    })

    it('reports a folder that was filled at the last moment as kept, like the one that was full, and as no error', async () => {
      folders = ['docs', 'late']
      serveFolderDelete('late', notEmpty)
      await asked(['docs', 'late'], false)
      confirmButton()?.click()

      await vi.waitFor(() => expect(title()).toBe('Nothing deleted'))
      expect(dialog()?.querySelector('.ui-alert--error')).toBeNull()
      const rows = Array.from(dialog()?.querySelectorAll('.media-removal-list__row') ?? [], (row) => row.textContent)
      expect(rows).toHaveLength(2)
      for (const row of rows) {
        expect(row).toContain(en['media.remove.kept'])
        expect(row).toContain(en['reason.media.not-empty'])
      }
    })
  })

  it('sends no folder that is not empty without the tick, and names it among what stayed when something else failed', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg'), media('f3', 'c.jpg', 'docs')]
    folders = ['docs', 'empty']
    const sent: string[] = []
    for (const path of ['docs', 'empty'])
      unregisterAll.push(
        registerEndpoint(`/api/media/folders/${path}`, {
          method: 'DELETE',
          handler: () => {
            sent.push(path)
            return {}
          },
        }),
      )
    unregisterAll.push(
      registerEndpoint('/api/media/f2', {
        method: 'DELETE',
        handler: () => {
          sent.push('f2')
          throw createError({ statusCode: 500, statusMessage: 'down' })
        },
      }),
    )
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))

    for (const name of ['docs', 'empty', 'b.jpg']) await select(wrapper, name)
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')
    await vi.waitFor(() =>
      expect(dialogButton('Delete 1 file and 1 folder permanently')?.hasAttribute('disabled')).toBe(false),
    )
    dialogButton('Delete 1 file and 1 folder permanently')?.click()

    await vi.waitFor(() => expect(dialog()?.querySelector('.media-remove__problems')).toBeTruthy())
    expect(sent).toEqual(['f2', 'empty'])
    const rows = Array.from(dialog()?.querySelectorAll('.media-removal-list__row') ?? [], (row) => row.textContent)
    expect(rows).toHaveLength(2)
    expect(rows[1]).toContain('docs')
    expect(rows[1]).toContain(en['media.remove.kept'])
    expect(rows[1]).toContain(en['reason.media.not-empty'])
  })

  it('drops the picks below a deleted folder, so they are never confirmed into the field', async () => {
    files = [media('f1', 'a.jpg', 'a'), media('f2', 'b.jpg')]
    folders = ['a']
    unregisterAll.push(
      registerEndpoint('/api/media/folders/a', {
        method: 'DELETE',
        handler: () => {
          deleted.push('f1')
          return {}
        },
      }),
    )
    const wrapper = await mountLibrary({ pick: true, multiple: true, initialSelected: ['f1'] })
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-a"]').exists()).toBe(true))

    await wrapper.get('[data-test="folder-a"]').trigger('contextmenu')
    const remove = await vi.waitFor(() => {
      const item = Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).find(
        (el) => el.textContent?.trim() === en['media.menu.delete'],
      )
      if (!item) throw new Error('no delete entry')
      return item
    })
    remove.click()
    await vi.waitFor(() => expect(dialog()).toBeTruthy())
    await vi.waitFor(() =>
      expect(document.body.querySelector('.media-remove__recursive')?.textContent).toContain('(1\u00a0file)'),
    )
    document.body.querySelector<HTMLInputElement>('.media-remove__recursive input')?.click()
    await vi.waitFor(() => expect(dialogButton(en['trash.purge'])?.hasAttribute('aria-disabled')).toBe(false))
    dialogButton(en['trash.purge'])?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())

    await wrapper.get('[data-test="file-f2"]').trigger('click')
    await wrapper
      .findAll('.media-pick-bar button')
      .find((b) => b.text() === en['media.useSelected'])
      ?.trigger('click')
    await vi.waitFor(() => expect(wrapper.emitted('confirm')).toEqual([[['f2']]]))
  })
})

describe('MediaLibrary paging and the trash entry', () => {
  it('goes back to the last page when a removal empties the page shown', async () => {
    files = Array.from({ length: 27 }, (_, i) => media(`f${i}`, `${String(i).padStart(2, '0')}.jpg`))
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f0"]').exists()).toBe(true))
    const next = wrapper.findAll('button').find((b) => b.text() === en['list.next'])
    await next?.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f26"]').exists()).toBe(true))

    await select(wrapper, '25.jpg')
    await select(wrapper, '26.jpg')
    await barButton(wrapper, en['media.selection.delete'])?.trigger('click')

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f0"]').exists()).toBe(true))
    expect(wrapper.find('.media-library__empty').exists()).toBe(false)
  })

  it('keeps the folder on the way into the trash', async () => {
    files = [media('f1', 'a.jpg', 'events')]
    folders = ['events']
    const wrapper = await mountLibrary({}, '/admin/media')
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-events"]').exists()).toBe(true))
    await wrapper.get('[data-test="folder-events"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))

    expect(wrapper.get('[data-test="media-trash-entry"]').attributes('href')).toBe('/admin/media?trash=1&folder=events')
  })
})

describe('MediaLibrary selection keys in the bar and the folders', () => {
  it('clears the selection with Escape in the bar and puts focus back on the listing', async () => {
    files = [media('f1', 'a.jpg')]
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await select(wrapper, 'a.jpg')

    const clear = barButton(wrapper, en['media.selection.clear'])
    boundaryCast<HTMLElement>(clear?.element, 'dom').focus()
    await key(boundaryCast<HTMLElement>(clear?.element, 'dom'), { key: 'Escape' })

    expect(wrapper.find('[data-test="media-selection-bar"]').exists()).toBe(false)
    await vi.waitFor(() => expect(document.activeElement).toBe(wrapper.get('[data-test="file-f1"]').element))
  })

  it('selects the page with Ctrl+A in the bar', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg')]
    const wrapper = await mountLibrary()
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))
    await select(wrapper, 'a.jpg')

    await key(boundaryCast<HTMLElement>(barButton(wrapper, en['media.selection.clear'])?.element, 'dom'), {
      key: 'a',
      ctrlKey: true,
    })

    expect(wrapper.get('[data-test="media-selection-bar"] .ui-bulkbar__count').text()).toBe(
      text('selection.countPlural', { n: 2 }),
    )
  })

  it('opens a folder with Enter while something is selected', async () => {
    files = [media('f1', 'a.jpg'), media('f2', 'b.jpg', 'docs')]
    folders = ['docs']
    const wrapper = await mountLibrary({ pick: true, multiple: true })
    await vi.waitFor(() => expect(wrapper.find('[data-test="folder-docs"]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await wrapper.get('[data-test="file-f1"]').trigger('click')

    await wrapper.get('[data-test="folder-docs"]').trigger('keydown', { key: 'Enter' })

    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f2"]').exists()).toBe(true))
  })

  it('clears only the listed picks in a multi-pick and keeps those in other folders', async () => {
    files = [media('f1', 'a.jpg')]
    const wrapper = await mountLibrary({ pick: true, multiple: true, initialSelected: ['elsewhere'] })
    await vi.waitFor(() => expect(wrapper.find('[data-test="file-f1"]').exists()).toBe(true))
    await wrapper.get('[data-test="file-f1"]').trigger('click')
    expect(wrapper.get('.media-pick-bar').text()).toContain(text('selection.countPlural', { n: 2 }))

    await barButton(wrapper, en['media.selection.clear'])?.trigger('click')

    expect(wrapper.get('.media-pick-bar').text()).toContain(en['selection.count'])
  })
})
