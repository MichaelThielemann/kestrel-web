import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, BulkJob, BulkJobFailure } from '#kestrel-admin/types/api'
import type { BulkVerb } from '../utils/bulk-outcome'
import { holdSystemManager } from '../utils/reason-text'
import BulkJobResult from './BulkJobResult.vue'

const { api } = vi.hoisted(() => ({
  api: vi.fn<(route: { path: string }, options?: { query?: Record<string, unknown> }) => Promise<unknown>>(),
}))
vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => api }))

const failure = (id: string, over: Partial<BulkJobFailure> = {}): BulkJobFailure => ({
  id,
  code: 'CONFLICT',
  message: 'media/default: raw text',
  retryable: false,
  ...over,
})
const moved: BulkJob = {
  id: 'j1',
  action: 'move',
  collection: 'media',
  body: { folder: 'reisen/2026' },
  query: {},
  total: 24,
  done: 20,
  failed: 4,
  open: 0,
  retryable: 1,
  state: 'finished',
  expiresAt: 5,
}
const purged: BulkJob = { ...moved, action: 'delete', body: {} }
const library: Record<string, string> = { f1: 'hafen.jpg', f2: 'markt.jpg' }
const trash: Record<string, string> = { f3: 'alt.jpg' }
let failures: BulkJobFailure[] = []
let left: string[] = []

beforeEach(() => {
  failures = []
  left = []
  const capabilities = {
    listBulkJobs: '/admin/bulk-jobs',
    readBulkJob: '/admin/bulk-jobs/:id',
    listMedia: '/media',
    listMediaTrash: '/media/trash',
  }
  useState('kestrel-schema').value = {
    schema: boundaryCast<AdminSchema>(
      {
        locales: { all: ['en'], primary: 'en', prefixPrimary: false },
        collections: [],
        features: ['bulk'],
        capabilities: Object.fromEntries(
          Object.entries(capabilities).map(([name, path]) => [name, { method: 'GET', path }]),
        ),
      },
      'json',
    ),
    error: null,
    generation: 0,
  }
  api.mockReset()
  api.mockImplementation(({ path }, options) => {
    if (path.startsWith('/admin/bulk-jobs/'))
      return Promise.resolve({
        ...moved,
        failures: { items: failures, total: failures.length },
        left: { items: left, total: left.length },
      })
    const named = path === '/media' ? library : trash
    const asked = typeof options?.query?.ids === 'string' ? options.query.ids.split(',') : Object.keys(named)
    const items = asked.filter((id) => named[id] !== undefined).map((id) => ({ id, filename: named[id] }))
    return Promise.resolve({ items, total: items.length })
  })
})
let unmount = () => {}
afterEach(() => {
  unmount()
  holdSystemManager(false)
})

async function show(job: BulkJob, verb: BulkVerb, names?: Record<string, string>): Promise<VueWrapper> {
  const wrapper = await mountSuspended(BulkJobResult, {
    props: { job, verb, ...(names === undefined ? {} : { origin: { names } }) },
  })
  unmount = () => wrapper.unmount()
  await vi.waitFor(() => expect(wrapper.find('.bulk-result').exists()).toBe(true))
  return wrapper
}
const move: BulkVerb = { kind: 'move', folder: 'reisen/2026' }
const links = (wrapper: VueWrapper) =>
  wrapper.findAll('.bulk-result a').map((link) => [link.text(), link.attributes('href')])
const headings = (wrapper: VueWrapper) => wrapper.findAll('h3').map((heading) => heading.text())
const textOf = (wrapper: VueWrapper) => wrapper.text().replace(/\s+/g, ' ')

describe('the result of a job on files', () => {
  it('names each file, leads to it in the library and says why it was not moved', async () => {
    failures = [failure('f1', { step: 'media.move', details: { reason: 'name-taken' } })]
    const wrapper = await show(moved, move)
    await vi.waitFor(() => expect(links(wrapper)).toEqual([['hafen.jpg', '/admin/media?file=f1']]))
    expect(textOf(wrapper)).toContain(en['reason.media.name-taken'])
    expect(textOf(wrapper)).toContain(en['reason.media.name-taken.fix'])
  })

  it('sets files apart of which nobody knows whether they were moved, and never calls them unchanged or saved', async () => {
    failures = [
      failure('f1', { code: 'TRANSIENT', writtenUnknown: true }),
      failure('f2', { code: 'TRANSIENT', retryable: true, writtenUnknown: true, details: { reason: 'run-lost' } }),
    ]
    const wrapper = await show(moved, move, library)
    expect(headings(wrapper)).toEqual([en['bulkJob.heading.retry'], en['bulkJob.heading.unknown']])
    expect(textOf(wrapper).split(en['bulkJob.files.moveUnknown'])).toHaveLength(3)
    expect(textOf(wrapper)).toContain(en['bulkJob.files.moveUnknown.lookFix'])
    expect(textOf(wrapper)).toContain(en['bulkJob.files.moveUnknown.fix'])
    expect(textOf(wrapper)).not.toContain(en['bulkJob.heading.written'])
  })

  it('names the run of an unknown outcome to an administrator alone', async () => {
    failures = [failure('f1', { code: 'INTERNAL', runId: 'run-7', writtenUnknown: true })]
    expect(textOf(await show(moved, move, library))).not.toContain('run-7')
    unmount()
    holdSystemManager(true)
    expect(textOf(await show(moved, move, library))).toContain('run-7')
  })

  it('leads to the trash for a file that stayed there, and names one that is gone for good without a link', async () => {
    failures = [
      failure('f3', { details: { referrers: [{ type: 'settings', id: 's', fields: ['logo'] }] } }),
      failure('f9', { code: 'NOT_FOUND' }),
    ]
    const wrapper = await show(purged, { kind: 'purge' })
    await vi.waitFor(() => expect(links(wrapper)[0]).toEqual(['alt.jpg', '/admin/media?trash=1']))
    expect(textOf(wrapper)).toContain(en['bulkJob.files.used'])
    expect(textOf(wrapper)).toContain(en['bulkJob.files.deleted'])
    expect(textOf(wrapper)).toContain(en['bulkJob.files.purgedBefore'])
    expect(textOf(wrapper)).not.toContain('f9')
  })

  it('does not call a file deleted of which nobody knows', async () => {
    failures = [failure('f9', { code: 'TRANSIENT', writtenUnknown: true })]
    const wrapper = await show(purged, { kind: 'purge' })
    await vi.waitFor(() => expect(links(wrapper)).toEqual([]))
    expect(textOf(wrapper)).not.toContain(en['bulkJob.files.deleted'])
    expect(wrapper.find('.bulk-result__row').text().startsWith(en['bulkJob.files.unnamed'])).toBe(true)
    expect(textOf(wrapper)).toContain(en['bulkJob.files.purgeUnknown'])
  })

  it('names the files a job did not reach', async () => {
    left = ['f1', 'f2']
    const wrapper = await show({ ...moved, state: 'cancelled', failed: 0, done: 22, open: 2 }, move)
    await vi.waitFor(() =>
      expect(links(wrapper)).toEqual([
        ['hafen.jpg', '/admin/media?file=f1'],
        ['markt.jpg', '/admin/media?file=f2'],
      ]),
    )
    expect(headings(wrapper)).toEqual([en['bulkJob.heading.left']])
  })

  it('does not call a file deleted that neither the library nor the trash lists', async () => {
    failures = [failure('f8', { code: 'FORBIDDEN' })]
    left = ['f9']
    const wrapper = await show(
      {
        ...purged,
        state: 'stopped',
        stop: { code: 'right-withdrawn', message: 'raw', fix: 'raw' },
        failed: 1,
        done: 22,
        open: 1,
      },
      { kind: 'purge' },
    )
    await vi.waitFor(() => expect(links(wrapper)).toEqual([]))
    expect(
      wrapper.findAll('.bulk-result__row').map((row) => row.text().startsWith(en['bulkJob.files.unnamed'])),
    ).toEqual([true, true])
    expect(textOf(wrapper)).not.toContain(en['bulkJob.files.deleted'])
  })

  it('calls a file deleted whose deletion is stored', async () => {
    failures = [failure('f9', { code: 'INTERNAL', written: true })]
    const wrapper = await show(purged, { kind: 'purge' })
    expect(wrapper.find('.bulk-result__row').text().startsWith(en['bulkJob.files.deleted'])).toBe(true)
    expect(links(wrapper)).toEqual([])
  })

  it('shows no technical id while the names cannot be read', async () => {
    failures = [failure('f1', { step: 'media.move', details: { reason: 'name-taken' } })]
    const answered = api.getMockImplementation()
    api.mockImplementation((route, options) =>
      route.path === '/media' ? Promise.reject(new Error('away')) : (answered?.(route, options) ?? Promise.resolve({})),
    )
    const wrapper = await show(moved, move)
    expect(links(wrapper)).toEqual([[en['bulkJob.files.unnamed'], '/admin/media?file=f1']])
  })
})
