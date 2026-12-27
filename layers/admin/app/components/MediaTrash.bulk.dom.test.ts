import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, BulkJob, MediaTrashItem } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { clearBulkJobs, useBulkJobs } from '../composables/useBulkJobs'
import { useToast } from '../composables/useToast'
import MediaTrash from './MediaTrash.vue'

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
  action: 'delete',
  collection: 'media',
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
let items: MediaTrashItem[] = []
let start: () => unknown = () => job

const trashed = (n: number): MediaTrashItem[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `f${i}`,
    filename: `bild-${i}.png`,
    folder: '',
    contentType: 'image/png',
    size: 2048,
    path: null,
    trashedAt: 1,
    expiresAt: Date.now() + 86_400_000,
    createdAt: 1,
    updatedAt: 1,
    provenance: { origin: 'human' },
    textOrigin: { alt: null, description: null, title: null },
    width: null,
    height: null,
    alt: null,
    title: null,
    description: null,
  }))

beforeEach(() => {
  sent.length = 0
  items = trashed(24)
  start = () => job
  world.schema = boundaryCast<AdminSchema>(
    {
      locales: { all: ['en'], primary: 'en', prefixPrimary: false },
      collections: [],
      features: ['bulk'],
      mediaTrash: true,
      capabilities: {
        listMediaTrash: { method: 'GET', path: '/media/trash' },
        purgeMedia: { method: 'POST', path: '/media/trash/purge' },
        listBulkJobs: { method: 'GET', path: '/admin/bulk-jobs' },
      },
      mediaBulk: { delete: { method: 'POST', path: '/admin/media/bulk/delete' } },
    },
    'json',
  )
  world.api = (route, options) => {
    const { path, method } = boundaryCast<{ path: string; method: string }>(route, 'host')
    const { body = {} } = boundaryCast<{ body?: Record<string, unknown> }>(options ?? {}, 'host')
    if (method === 'GET') return Promise.resolve({ items, total: items.length })
    sent.push({ path, body })
    return Promise.resolve().then(() => (path.endsWith('/bulk/delete') ? start() : { ids: body.ids, skipped: [] }))
  }
})
let unmount = () => {}
afterEach(() => {
  unmount()
  clearBulkJobs()
  useToast().clear()
})

const dialog = () => document.body.querySelector('.ui-dialog__content')
async function purgeAll() {
  const wrapper = await mountSuspended(MediaTrash, { attachTo: document.body })
  unmount = () => wrapper.unmount()
  await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(items.length))
  await wrapper.find<HTMLInputElement>('thead input[type="checkbox"]').setValue(true)
  await wrapper
    .findAll('button')
    .find((entry) => entry.text() === en['media.trash.purge'])
    ?.trigger('click')
  await vi.waitFor(() => expect(dialog()).not.toBeNull())
  document.body.querySelector<HTMLButtonElement>('[data-test="remove-confirm"]')?.click()
  return wrapper
}

describe('deleting many files of the trash for good', () => {
  it('starts a job after the question, closes the dialog and reads the trash again once the job has ended', async () => {
    const wrapper = await purgeAll()
    await vi.waitFor(() => expect(dialog()).toBeNull())
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      path: '/admin/media/bulk/delete',
      body: { selection: { kind: 'entries', entries: items.map(({ id }) => ({ id })) } },
    })
    expect(wrapper.text()).not.toContain('24 selected')
    items = items.slice(0, 1)
    useBulkJobs().apply([{ ...job, state: 'finished', done: 23, failed: 1, open: 0, expiresAt: 5 }])
    await vi.waitFor(() => expect(wrapper.findAll('tbody tr')).toHaveLength(1))
  })

  it('stays open with cause and fix when the server does not start it', async () => {
    start = () => {
      throw new ApiError(409, 'raw', 'CONFLICT', false, undefined, 'bulk.start', { reason: 'too-many-jobs' })
    }
    const wrapper = await purgeAll()
    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['reason.bulk.too-many-jobs']))
    expect(dialog()?.textContent).toContain(en['reason.bulk.too-many-jobs.fix'])
    expect(dialog()?.querySelector('.ui-alert--warning')?.textContent).toContain(en['reason.bulk.too-many-jobs'])
    expect(wrapper.findAll('tbody tr')).toHaveLength(24)
    document.body.querySelector<HTMLButtonElement>('[data-test="remove-cancel"]')?.click()
    await vi.waitFor(() => expect(dialog()).toBeNull())
  })

  it('offers the sign-in when the session has ended before the start', async () => {
    start = () => {
      throw new ApiError(401, 'not authenticated', 'UNAUTHENTICATED', false)
    }
    await purgeAll()
    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['error.sessionExpired']))
    expect(dialog()?.querySelector('a[target="_blank"]')).not.toBeNull()
  })

  it('sends the ids itself up to 20 files', async () => {
    items = trashed(20)
    await purgeAll()
    await vi.waitFor(() => expect(sent.map(({ path }) => path)).toEqual(['/media/trash/purge']))
  })
})
