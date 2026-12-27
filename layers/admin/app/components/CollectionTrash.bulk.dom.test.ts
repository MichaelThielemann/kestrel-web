import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, BulkJob, CollectionTrashItem } from '#kestrel-admin/types/api'
import type { AdminCollection } from '#kestrel-admin/types/kestrel'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { clearBulkJobs, useBulkJobs } from '../composables/useBulkJobs'
import { useToast } from '../composables/useToast'
import { fixOf } from '../utils/display-text'
import CollectionTrash from './CollectionTrash.vue'

const { world } = vi.hoisted(() => ({
  world: { schema: {}, api: (_route: unknown, _options?: unknown): Promise<unknown> => Promise.resolve({}) },
}))
mockNuxtImport('useSchema', () => () => ({
  schema: computed(() => world.schema),
  error: computed(() => null),
  load: () => Promise.resolve('ok' as const),
  clear: () => {},
}))
vi.mock('#kestrel-admin/composables/useAdminApi', () => ({
  useAdminApi: () => (route: unknown, options?: unknown) => world.api(route, options),
}))

const job: BulkJob = {
  id: 'j1',
  action: 'restore',
  collection: 'pages',
  body: {},
  query: {},
  total: 24,
  done: 0,
  failed: 0,
  open: 24,
  retryable: 0,
  state: 'running',
}
const sent: { path: string; body: Record<string, unknown> }[] = []
let items: CollectionTrashItem[] = []
let documents: Record<string, Record<string, unknown>> = {}
let start: () => unknown = () => job

const row = (
  id: string,
  fields: Record<string, unknown>,
  over: Partial<CollectionTrashItem> = {},
): CollectionTrashItem =>
  boundaryCast<CollectionTrashItem>(
    {
      id,
      type: 'pages',
      documentId: `d-${id}`,
      kind: 'document',
      locale: 'en',
      fields: { title: `Page ${id}`, ...fields },
      deletedAt: Date.now(),
      deletedBy: null,
      expiresAt: Date.now() + 86_400_000,
      translations: [],
      ...over,
    },
    'json',
  )
const rows = (n: number, live = 0): CollectionTrashItem[] =>
  Array.from({ length: n }, (_, i) => row(`row${i}`, { status: i < live ? 'published' : 'draft' }))

function pages(over: Partial<AdminCollection> = {}): AdminCollection {
  return boundaryCast<AdminCollection>(
    {
      name: 'pages',
      mode: 'multi',
      fields: {
        title: { type: 'text' },
        status: {
          type: 'enum',
          options: {
            choices: [
              { value: 'draft', label: 'Draft' },
              { value: 'published', label: 'Published' },
            ],
          },
        },
      },
      workflow: { field: 'status', live: 'published', draft: 'draft' },
      routed: true,
      capabilities: {
        trash: { method: 'GET', path: '/admin/pages/trash' },
        restoreFromTrash: { method: 'POST', path: '/admin/pages/trash/:entry/restore' },
        readAny: { method: 'GET', path: '/admin/pages/:id' },
      },
      bulk: { restore: { method: 'POST', path: '/admin/pages/bulk/restore' } },
      ...over,
    },
    'json',
  )
}

beforeEach(() => {
  sent.length = 0
  items = rows(24)
  documents = {}
  start = () => job
  world.api = (route, options) => {
    const { path, method } = boundaryCast<{ path: string; method: string }>(route, 'host')
    const { body = {} } = boundaryCast<{ body?: Record<string, unknown> }>(options ?? {}, 'host')
    if (path === '/admin/pages/trash') return Promise.resolve({ items, total: items.length, recordsActor: false })
    if (method === 'GET') {
      const document = documents[path.split('/').pop() ?? '']
      if (path.endsWith('down')) return Promise.reject(new ApiError(500, 'down', 'INTERNAL'))
      return document === undefined ? Promise.reject(new ApiError(404, 'gone', 'NOT_FOUND')) : Promise.resolve(document)
    }
    sent.push({ path, body })
    return Promise.resolve().then(() =>
      path.endsWith('/bulk/restore') ? start() : { id: 'x', updatedAt: 1, status: 'draft' },
    )
  }
})
let unmount = () => {}
afterEach(() => {
  unmount()
  clearBulkJobs()
  useToast().clear()
})

const dialog = () => document.body.querySelector('.ui-dialog__content')
const dialogButton = (label: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>('.ui-dialog__content button')].find(
    (entry) => entry.textContent?.trim() === label,
  )
const textOf = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ') ?? ''

async function restoreAll(schema = pages()): Promise<VueWrapper> {
  world.schema = boundaryCast<AdminSchema>(
    {
      locales: { all: ['en', 'de'], primary: 'en', prefixPrimary: false },
      collections: [schema],
      features: ['bulk', 'trash'],
      capabilities: { listBulkJobs: { method: 'GET', path: '/admin/bulk-jobs' } },
    },
    'json',
  )
  const wrapper = await mountSuspended(CollectionTrash, {
    props: { collection: 'pages', plural: 'Pages', schema },
    attachTo: document.body,
  })
  unmount = () => wrapper.unmount()
  await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(items.length))
  await wrapper.find<HTMLInputElement>('thead input[type="checkbox"]').setValue(true)
  await wrapper
    .findAll('button')
    .find((entry) => entry.text() === en['trash.restore'])
    ?.trigger('click')
  return wrapper
}

describe('restoring many entries from the trash', () => {
  it('starts one job with the rows, keeps their names, lets go of the selection and reads the trash again once it has ended', async () => {
    const wrapper = await restoreAll()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toMatchObject({
      path: '/admin/pages/bulk/restore',
      body: { selection: { kind: 'entries', entries: items.map(({ id }) => ({ id })) } },
    })
    expect(sent[0]?.body).not.toHaveProperty('query')
    expect(dialog()).toBeNull()
    await vi.waitFor(() => expect(wrapper.text()).not.toContain('24 selected'))
    await vi.waitFor(() => expect(useBulkJobs().origin('j1')).toBeDefined())
    expect(useBulkJobs().origin('j1')).toMatchObject({ names: { row0: 'Page row0' }, documents: { row0: 'd-row0' } })
    items = items.slice(0, 1)
    useBulkJobs().apply([{ ...job, state: 'finished', done: 23, failed: 1, open: 0, expiresAt: 5 }])
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
  })

  it('asks first, with their number, where entries would be public again, and sends the consent', async () => {
    items = rows(24, 10)
    await restoreAll()
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(sent).toEqual([])
    expect(textOf(dialog())).toContain(en['trash.restoreDialog.title'].replace('{n}', '24'))
    expect(textOf(dialog())).toContain(en['trash.restoreDialog.warnPlural'].replace('{n}', '10'))
    expect(textOf(dialog())).toContain(en['trash.restoreDialog.emptyNote'])
    dialogButton(en['trash.restoreEntries'].replace('{n}', '24'))?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(sent).toHaveLength(1)
    expect(sent[0]?.body).toMatchObject({
      query: { confirmed: 'true' },
      selection: { entries: items.map(({ id }) => ({ id })) },
    })
  })

  it('sends nothing when the question is cancelled', async () => {
    items = rows(24, 1)
    const wrapper = await restoreAll()
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialogButton(en['common.cancel'])?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(sent).toEqual([])
    expect(wrapper.text()).toContain('24 selected')
  })

  it('counts a translation as public where its entry is, or where nobody can tell, and names the entry it belongs to', async () => {
    const translation = (id: string) =>
      row(id, {}, { kind: 'translation', locale: 'de', fields: { title: `Seite ${id}` } })
    items = [...rows(22), translation('live'), translation('draft'), translation('gone'), translation('down')]
    documents = { 'd-live': { id: 'd-live', status: 'published' }, 'd-draft': { id: 'd-draft', status: 'draft' } }
    await restoreAll()
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(textOf(dialog())).toContain(en['trash.restoreDialog.warnTranslationPlural'].replace('{n}', '2'))
    dialogButton(en['trash.restoreEntries'].replace('{n}', '26'))?.click()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(
      boundaryCast<{ selection: { entries: unknown[] } }>(sent[0]?.body, 'host').selection.entries.slice(21),
    ).toEqual([
      { id: 'row21' },
      { id: 'live', translationOf: 'd-live' },
      { id: 'draft', translationOf: 'd-draft' },
      { id: 'gone', translationOf: 'd-gone' },
      { id: 'down', translationOf: 'd-down' },
    ])
    await vi.waitFor(() => expect(useBulkJobs().origin('j1')?.names.live).toBe('Seite live (DE)'))
  })

  it('asks for every page of a collection without a state, and for none of one without addresses', async () => {
    await restoreAll(pages({ workflow: undefined }))
    await vi.waitFor(() =>
      expect(textOf(dialog())).toContain(en['trash.restoreDialog.warnPlural'].replace('{n}', '24')),
    )
    expect(textOf(dialog())).not.toContain(en['trash.restoreDialog.emptyNote'])
    unmount()
    await restoreAll(pages({ workflow: undefined, routed: false }))
    await vi.waitFor(() => expect(sent).toHaveLength(1))
  })

  it('keeps the question open with cause and fix when the server does not start the job', async () => {
    items = rows(24, 24)
    start = () => {
      throw new ApiError(409, 'raw', 'CONFLICT', false, undefined, 'bulk.start', { reason: 'too-many-jobs' })
    }
    const wrapper = await restoreAll()
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    dialogButton(en['trash.restoreEntries'].replace('{n}', '24'))?.click()
    await vi.waitFor(() => expect(textOf(dialog())).toContain(en['reason.bulk.too-many-jobs']))
    expect(textOf(dialog())).toContain(en['reason.bulk.too-many-jobs.fix'])
    expect(textOf(dialog()).indexOf(en['reason.bulk.too-many-jobs'])).toBeLessThan(
      textOf(dialog()).indexOf(en['trash.restoreDialog.status']),
    )
    expect(wrapper.text()).toContain('24 selected')
  })

  it('says why in a toast where nothing was asked', async () => {
    start = () => {
      throw new ApiError(409, 'raw', 'CONFLICT', false, undefined, 'bulk.start', { reason: 'too-many-jobs' })
    }
    await restoreAll()
    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    expect(useToast().items[0]?.type).toBe('warning')
    expect(fixOf(useToast().items[0]?.message ?? '')).toBe(en['reason.bulk.too-many-jobs.fix'])
  })

  it('restores one after the other up to 20 rows, and where the server offers no job', async () => {
    items = rows(20)
    await restoreAll()
    await vi.waitFor(() => expect(sent).toHaveLength(20))
    unmount()
    sent.length = 0
    items = rows(24)
    await restoreAll(pages({ bulk: {} }))
    await vi.waitFor(() => expect(sent).toHaveLength(24))
    expect(sent.every(({ path }) => path.includes('/trash/'))).toBe(true)
  })
})
