import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { getQuery, readBody, setResponseStatus } from 'h3'
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest'
import { computed, nextTick, reactive } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, BulkJob, MediaItem } from '#kestrel-admin/types/api'
import { optionElements } from '../utils/__fixtures__/select'
import { clearBulkJobs } from '../composables/useBulkJobs'
import { useToast } from '../composables/useToast'
import MediaLibrary from './MediaLibrary.vue'

const capabilities: AdminSchema['capabilities'] = {
  listMediaFolders: { method: 'GET', path: '/media/folders' },
  listMedia: { method: 'GET', path: '/media', maxLimit: 200 },
  updateMedia: { method: 'PATCH', path: '/media/:id' },
  renameMediaFolder: { method: 'PATCH', path: '/media/folders/*path' },
  deleteMedia: { method: 'DELETE', path: '/media/:id' },
  listBulkJobs: { method: 'GET', path: '/admin/bulk-jobs' },
}
const jobs = { move: { method: 'POST' as const, path: '/admin/media/bulk/move' } }
const schema = reactive<AdminSchema>({
  locales: { all: ['en'], primary: 'en', prefixPrimary: false },
  collections: [],
  features: ['bulk'],
  capabilities,
  mediaBulk: jobs,
  bulkMaxEntries: 1000,
})
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  refresh: () => Promise.resolve('ok' as const),
  clear: () => {},
}))

const media = (n: number, folder: string): MediaItem => ({
  id: `f${n}`,
  filename: `picture-${n}.jpg`,
  folder,
  contentType: 'image/jpeg',
  size: 10,
  path: `/media/f${n}/picture.jpg`,
  available: true,
  createdAt: n,
  updatedAt: 1000 + n,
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
})
const running: BulkJob = {
  id: 'j1',
  action: 'move',
  collection: 'media',
  body: { folder: 'travel' },
  query: {},
  total: 40,
  done: 0,
  failed: 0,
  open: 40,
  retryable: 0,
  state: 'running',
}
const text = (key: keyof typeof en, params: Record<string, string | number> = {}) =>
  Object.entries(params).reduce<string>((s, [k, v]) => s.replace(`{${k}}`, String(v)), en[key])

describe('moving files and folders of the media library without dragging', () => {
  let files: MediaItem[] = []
  let folders: string[] = []
  let sent: { path: string; body: Record<string, unknown> }[] = []
  let refuse: string | null = null

  beforeEach(() => {
    files = Array.from({ length: 40 }, (_, n) => media(n, ''))
    folders = ['travel', 'travel/2024', 'press']
    sent = []
    refuse = null
    Object.assign(schema, { capabilities, mediaBulk: jobs, features: ['bulk'] })
    useToast().clear()
    localStorage.removeItem('kestrel-media-view')
    const on = (
      path: string,
      method: 'GET' | 'POST' | 'PATCH',
      handler: Parameters<typeof registerEndpoint>[1] extends infer T
        ? Extract<T, { handler: unknown }>['handler']
        : never,
    ) => onTestFinished(registerEndpoint(path, { method, handler }))
    on('/api/limits', 'GET', () => ({ maxUploadBytes: null }))
    on('/api/media/folders', 'GET', () =>
      folders.map((folder) => ({ folder, count: files.filter((file) => file.folder === folder).length })),
    )
    on('/api/media', 'GET', (event) => {
      const { offset = 0, limit = 25, folder, q } = getQuery(event)
      const all = files.filter((file) =>
        typeof q === 'string' ? file.filename.includes(q) : file.folder === (folder ?? ''),
      )
      return { items: all.slice(Number(offset), Number(offset) + Number(limit)), total: all.length }
    })
    on('/api/admin/media/bulk/move', 'POST', async (event) => {
      sent.push({ path: 'job', body: boundaryCast<Record<string, unknown>>(await readBody(event), 'json') })
      if (refuse === null) return running
      setResponseStatus(event, 409)
      return { error: 'raw', code: 'CONFLICT', retryable: false, step: 'bulk.start', details: { reason: refuse } }
    })
    for (const file of [...files, media(98, 'press'), media(99, 'travel')]) {
      on(`/api/media/${file.id}`, 'PATCH', async (event) => {
        const body = boundaryCast<Record<string, unknown>>(await readBody(event), 'json')
        sent.push({ path: file.id, body })
        files = files.map((entry) => (entry.id === file.id ? { ...entry, folder: String(body.folder) } : entry))
        return { ...file, folder: body.folder }
      })
    }
    on('/api/media/folders/travel', 'PATCH', async (event) => {
      sent.push({ path: 'folder:travel', body: boundaryCast<Record<string, unknown>>(await readBody(event), 'json') })
      folders = folders.map((folder) => folder.replace(/^travel/, 'press/travel'))
      return { moved: 0 }
    })
  })
  afterEach(() => {
    clearBulkJobs()
  })

  async function mounted(props: Record<string, unknown> = {}, route = '/') {
    const wrapper = await mountSuspended(MediaLibrary, { props, route, attachTo: document.body })
    onTestFinished(() => wrapper.unmount())
    await expect.poll(() => wrapper.findAll('[data-test^="file-"]').length).toBeGreaterThan(0)
    const bar = () => wrapper.find('[data-test="media-selection-bar"]')
    const button = (name: string | RegExp) =>
      bar()
        .findAll('button')
        .find((node) => (typeof name === 'string' ? node.text() === name : name.test(node.text())))
    const dialog = () => document.body.querySelector('.ui-dialog__content')
    const open = async () => {
      dialog()
        ?.querySelector('[role="combobox"]')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      await expect.poll(() => optionElements().length).toBeGreaterThan(0)
    }
    const confirm = () => dialog()?.querySelector<HTMLButtonElement>('[data-test="move-confirm"]')
    return {
      wrapper,
      bar,
      button,
      dialog,
      confirm,
      press: async (name: string) => {
        expect(button(name)?.text(), `the bar has "${name}"`).toBe(name)
        await button(name)?.trigger('click')
      },
      tick: async (name: string, on = true) => {
        await wrapper
          .findAll<HTMLInputElement>('input[type="checkbox"]')
          .find((node) => node.attributes('aria-label') === text('media.selection.selectItem', { name }))
          ?.setValue(on)
      },
      title: () => dialog()?.querySelector('.ui-dialog__title')?.textContent?.trim(),
      open,
      choose: async (label: string) => {
        await open()
        optionElements()
          .find((node) => node.textContent?.trim() === label)
          ?.click()
        await expect.poll(() => optionElements().length).toBe(0)
      },
      facts: () => [...(dialog()?.querySelectorAll('.ui-facts p') ?? [])].map((line) => line.textContent),
    }
  }

  it('moves every chosen file, also those of other pages, as one job with the version each was read with', async () => {
    const { tick, press, bar, dialog, title, confirm, choose, facts } = await mounted()
    await tick('picture-0.jpg')
    await press('Select all 40 files')
    await expect.poll(() => bar().text()).toContain('40 selected, 15 not on this page')
    await press('Move')
    expect(title()).toBe('Move 40 files')
    expect(facts()).toEqual([text('media.facts.elsewhere_other', { n: 15, total: 40 })])
    expect(confirm()?.disabled).toBe(true)
    await choose('travel › 2024')
    expect(confirm()?.textContent?.trim()).toBe('Move 40 files')
    confirm()?.click()
    await expect.poll(dialog).toBeNull()
    expect(sent).toHaveLength(1)
    expect(sent[0]?.body.body).toEqual({ folder: 'travel/2024' })
    const { entries } = boundaryCast<{ entries: { id: string; updatedAt: number }[] }>(sent[0]?.body.selection, 'json')
    expect(entries.map(({ id, updatedAt }) => `${id}:${updatedAt}`).sort()).toEqual(
      files.map(({ id, updatedAt }) => `${id}:${updatedAt}`).sort(),
    )
    await expect.poll(() => bar().exists()).toBe(false)
  }, 20_000)

  it('offers every folder but the one all of it is in already, the top level first', async () => {
    files.push(media(99, 'travel'))
    const { tick, press, open } = await mounted({}, '/?folder=travel')
    await tick('picture-99.jpg')
    await press('Move')
    await open()
    await expect
      .poll(() => optionElements().map((node) => node.textContent?.trim()))
      .toEqual([en['media.topLevel'], 'press', 'travel › 2024'])
  }, 20_000)

  it('moves a few files and a folder from the browser, says so, and lets go of them', async () => {
    const { tick, press, bar, dialog, confirm, choose, title } = await mounted()
    await tick('travel')
    await tick('picture-3.jpg')
    await press('Move')
    expect(title()).toBe('Move 1 file and 1 folder')
    await choose('press')
    confirm()?.click()
    await expect
      .poll(() => sent)
      .toEqual([
        { path: 'folder:travel', body: { path: 'press/travel' } },
        { path: 'f3', body: { folder: 'press' } },
      ])
    await expect.poll(dialog).toBeNull()
    await expect.poll(() => bar().exists()).toBe(false)
    expect(useToast().items.map(({ message }) => message)).toEqual(['Move to “press”: 2 done'])
  }, 20_000)

  it('leaves files that are in the target folder where they are, and says how many', async () => {
    files = [media(0, ''), media(1, ''), media(98, 'press')]
    const { wrapper, tick, press, confirm, choose, facts } = await mounted()
    await wrapper.get('input[type="search"]').setValue('picture')
    await expect.poll(() => wrapper.find('[data-test="file-f98"]').exists()).toBe(true)
    for (const name of ['picture-0.jpg', 'picture-1.jpg', 'picture-98.jpg']) await tick(name)
    await press('Move')
    await choose('press')
    expect(facts()).toEqual([text('media.moveTo.there_one', { n: 1 })])
    expect(confirm()?.textContent?.trim()).toBe('Move 2 files')
    confirm()?.click()
    await expect.poll(() => sent.map(({ path }) => path)).toEqual(['f0', 'f1'])
    await expect.poll(() => useToast().items.map(({ message }) => message)).toEqual(['2 files moved to “press”'])
  }, 20_000)

  it('stays open and says why where the server does not start the job', async () => {
    refuse = 'too-many-jobs'
    const { tick, press, bar, dialog, confirm, choose } = await mounted()
    await tick('picture-0.jpg')
    await press('Select all 40 files')
    await expect.poll(() => bar().text()).toContain('40 selected')
    await press('Move')
    await choose('press')
    confirm()?.click()
    await expect.poll(() => dialog()?.textContent).toContain(en['reason.bulk.too-many-jobs'])
    expect(bar().text()).toContain('40 selected')
    expect(useToast().items).toHaveLength(0)
  }, 20_000)

  it('asks before a drop takes files of other pages along, with the folder it was dropped on chosen', async () => {
    const { wrapper, tick, press, bar, title, confirm } = await mounted()
    await tick('picture-0.jpg')
    await press('Select all 40 files')
    await expect.poll(() => bar().text()).toContain('40 selected')
    const dataTransfer = {
      setData: () => {},
      effectAllowed: '',
      dropEffect: '',
      types: ['application/x-kestrel-media'],
    }
    const drag = (type: string) => Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer })
    wrapper.get('[data-test="file-f0"]').element.dispatchEvent(drag('dragstart'))
    wrapper.get('[data-test="folder-press"]').element.dispatchEvent(drag('drop'))
    await expect.poll(title).toBe('Move 40 files')
    expect(sent).toEqual([])
    expect(confirm()?.disabled).toBe(false)
    confirm()?.click()
    await expect.poll(() => sent.map(({ body }) => body.body)).toEqual([{ folder: 'press' }])
  }, 20_000)

  it('is offered where a drop is allowed, and not in a picker', async () => {
    const { tick, button } = await mounted()
    await tick('picture-0.jpg')
    expect(button('Move')).toBeDefined()
    schema.capabilities = { listMediaFolders: capabilities.listMediaFolders!, listMedia: capabilities.listMedia! }
    await nextTick()
    expect(button('Move')).toBeUndefined()
    schema.capabilities = capabilities
    const picker = await mounted({ pick: true, multiple: true })
    await picker.tick('picture-0.jpg')
    expect(picker.button('Move')).toBeUndefined()
  }, 20_000)

  it('is in the context menu, for the one file it was opened on and for the whole choice', async () => {
    const { wrapper, tick, press, bar, title } = await mounted()
    const items = () => [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    const openOn = async (id: string) => {
      await wrapper.get(`[data-test="file-${id}"]`).trigger('contextmenu')
      await expect.poll(() => items().length).toBeGreaterThan(0)
    }
    await openOn('f1')
    items()
      .find((node) => node.textContent?.trim() === en['media.menu.move'])
      ?.click()
    await expect.poll(title).toBe('Move “picture-1.jpg”')
    document.body.querySelector<HTMLButtonElement>('.ui-dialog__footer button')?.click()
    await expect.poll(title).toBeUndefined()

    await tick('picture-0.jpg')
    await press('Select all 40 files')
    await expect.poll(() => bar().text()).toContain('40 selected')
    await openOn('f0')
    expect(items().map((node) => node.textContent?.trim())).toEqual(['Move 40 files', 'Delete 40 files'])
  }, 20_000)

  it('counts files as files, folders as folders and a mix of both as items in the context menu', async () => {
    const { wrapper, tick } = await mounted()
    const menu = async (target: string) => {
      await wrapper.get(`[data-test="${target}"]`).trigger('contextmenu')
      const items = () => [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      await expect.poll(() => items().length).toBeGreaterThan(0)
      const labels = items().map((node) => node.textContent?.trim())
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await expect.poll(() => items().length).toBe(0)
      return labels[0]
    }
    await tick('travel')
    await tick('press')
    expect(await menu('folder-travel')).toBe('Move 2 folders')
    await tick('press', false)
    await tick('picture-3.jpg')
    expect(await menu('folder-travel')).toBe('Move 2 items')
  }, 20_000)

  it('says what to do where there is no other folder', async () => {
    folders = []
    const { tick, press, dialog, confirm } = await mounted()
    await tick('picture-0.jpg')
    await press('Move')
    expect(dialog()?.textContent).toContain(en['media.moveTo.noFolder'])
    expect(dialog()?.textContent).toContain(en['media.moveTo.noFolder.fix'])
    expect(confirm()?.disabled).toBe(true)
  }, 20_000)

  it('says that the folders are chosen themselves where that leaves none to move to', async () => {
    const { wrapper, tick, press, dialog, confirm } = await mounted()
    for (const folder of folders.filter((path) => !path.includes('/'))) await tick(folder)
    expect(wrapper.find('[role="toolbar"]').exists()).toBe(true)
    await press('Move')
    expect(dialog()?.textContent).toContain(en['media.moveTo.allChosen'])
    expect(dialog()?.textContent).toContain(en['media.moveTo.allChosen.fix'])
    expect(confirm()?.disabled).toBe(true)
  }, 20_000)
})
