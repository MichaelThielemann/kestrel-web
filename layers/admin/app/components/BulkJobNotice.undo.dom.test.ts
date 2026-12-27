import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, BulkJob, BulkJobFailure } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { clearBulkJobs, useBulkJobs } from '../composables/useBulkJobs'
import { currentQuestion } from '../composables/useConfirmQuestion'
import { useSchema } from '../composables/useSchema'
import { useToast } from '../composables/useToast'
import { replyToQuestion } from '../utils/__fixtures__/answer-question'
import { fixOf } from '../utils/display-text'
import BulkJobNotice from './BulkJobNotice.vue'

const { api } = vi.hoisted(() => ({
  api: vi.fn<
    (
      route: { method: string; path: string },
      options?: { body?: Record<string, unknown>; query?: { limit?: number; offset?: number } },
    ) => Promise<unknown>
  >(),
}))
vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => api }))

const deleted = (over: Partial<BulkJob> = {}): BulkJob => ({
  id: 'j1',
  action: 'delete',
  collection: 'pages',
  body: {},
  query: {},
  total: 24,
  done: 24,
  failed: 0,
  open: 0,
  retryable: 0,
  state: 'finished',
  expiresAt: 5,
  ...over,
})
const restoring: BulkJob = {
  ...deleted({ id: 'j2', action: 'restore', state: 'running', done: 0, open: 24 }),
  expiresAt: undefined,
}
let jobs: BulkJob[] = []
let start: () => BulkJob = () => restoring
let failures: BulkJobFailure[] = []
const failedOn = (from: number, count: number, written: boolean): BulkJobFailure[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `row${from + index}`,
    code: 'INTERNAL',
    message: 'raw',
    retryable: false,
    ...(written ? { written } : {}),
  }))

const get = (path: string) => ({ method: 'GET', path })
const post = (path: string) => ({ method: 'POST', path })
beforeEach(() => {
  jobs = [deleted()]
  start = () => restoring
  failures = []
  const pages = {
    name: 'pages',
    mode: 'multi',
    routed: true,
    fields: { title: { type: 'text' } },
    workflow: { field: 'status', live: 'published', draft: 'draft' },
    label: { plural: { en: 'Pages' } },
    capabilities: { trash: get('/admin/pages/trash') },
    bulk: { restore: post('/admin/pages/bulk/restore') },
  }
  const capabilities = {
    listBulkJobs: get('/admin/bulk-jobs'),
    readBulkJob: get('/admin/bulk-jobs/:id'),
    removeBulkJob: { method: 'DELETE', path: '/admin/bulk-jobs/:id' },
    retryBulkJob: post('/admin/bulk-jobs/:id/retry'),
  }
  useState('kestrel-schema').value = {
    schema: boundaryCast<AdminSchema>(
      {
        locales: { all: ['en'], primary: 'en', prefixPrimary: false },
        collections: [pages],
        features: ['bulk', 'trash'],
        capabilities,
      },
      'json',
    ),
    error: null,
    generation: 0,
  }
  api.mockReset()
  api.mockImplementation(({ method, path }, options) =>
    Promise.resolve().then(() => {
      if (path === '/admin/bulk-jobs') return { items: jobs, total: jobs.length }
      const id = path.split('/').pop()
      if (method === 'DELETE') {
        jobs = jobs.filter((job) => job.id !== id)
        return { id }
      }
      if (method === 'POST') {
        const job = start()
        jobs = [job, ...jobs]
        return job
      }
      const { limit = 50, offset = 0 } = options?.query ?? {}
      return {
        ...jobs.find((job) => job.id === id),
        failures: { items: failures.slice(offset, offset + limit), total: failures.length },
        left: { items: [], total: 0 },
      }
    }),
  )
})
let unmount = () => {}
afterEach(() => {
  unmount()
  clearBulkJobs()
  useToast().clear()
  useSchema().clear()
})

const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((entry) => entry.textContent?.trim() === name)
const notice = () => document.querySelector('.bulk-notice')?.textContent?.replace(/\s+/g, ' ') ?? ''
const sent = () =>
  api.mock.calls
    .filter(([{ method }]) => method !== 'GET')
    .map(([{ method, path }, options]) => ({ method, path, ...options }))
async function page() {
  const wrapper = await mountSuspended(BulkJobNotice, { attachTo: document.body })
  unmount = () => wrapper.unmount()
  await vi.waitFor(() => expect(notice()).not.toBe(''))
}

describe('undoing a job that moved entries to the trash', () => {
  it('stays in the notice with its undo, also on a page opened later, until the notice is closed', async () => {
    await page()
    expect(notice()).toContain('24 entries from “Pages” moved to the trash.')
    expect(button(en['bulkJob.undo'])).toBeDefined()
    expect(useToast().items).toEqual([])
    document.querySelector<HTMLButtonElement>(`button[aria-label="${en['transfer.notice.dismiss']}"]`)?.click()
    await vi.waitFor(() =>
      expect(sent().map(({ method, path }) => `${method} ${path}`)).toEqual(['DELETE /admin/bulk-jobs/j1']),
    )
  })

  it('asks before pages would be public again, then starts the restore of that job and lets the job go', async () => {
    await page()
    button(en['bulkJob.undo'])?.click()
    expect((await replyToQuestion(false)).warning).toContain(en['bulkJob.undo.live'])
    expect(sent()).toEqual([])
    button(en['bulkJob.undo'])?.click()
    await replyToQuestion(true)
    await vi.waitFor(() => expect(notice()).toContain('Restore: 0 of 24.'))
    expect(sent()[0]).toMatchObject({
      path: '/admin/pages/bulk/restore',
      body: { selection: { kind: 'job', job: 'j1' }, query: { confirmed: 'true' } },
    })
    expect(boundaryCast<{ selection: object }>(sent()[0]?.body, 'host').selection).toEqual({ kind: 'job', job: 'j1' })
    await vi.waitFor(() => expect(sent()[1]).toMatchObject({ method: 'DELETE', path: '/admin/bulk-jobs/j1' }))
    expect(button(en['bulkJob.undo'])).toBeUndefined()
  })

  it('counts the entries that are in the trash although a step behind the delete failed', async () => {
    failures = [...failedOn(0, 60, false), ...failedOn(60, 60, true)]
    jobs = [deleted({ total: 140, done: 20, failed: 120 })]
    await page()
    button(en['bulkJob.undo'])?.click()
    expect((await replyToQuestion(false)).title).toBe('Restore 80 entries?')
    expect(sent()).toEqual([])
  })

  it('is offered where such a step failed for every entry, and not where nothing was deleted', async () => {
    failures = failedOn(0, 24, true)
    jobs = [deleted({ done: 0, failed: 24 })]
    await page()
    await vi.waitFor(() => expect(button(en['bulkJob.undo'])).toBeDefined())
    unmount()
    clearBulkJobs()
    failures = failedOn(0, 24, false)
    await page()
    await vi.waitFor(() =>
      expect(api.mock.calls.filter(([{ path }]) => path === '/admin/bulk-jobs/j1')).toHaveLength(2),
    )
    await flushPromises()
    expect(button(en['bulkJob.undo'])).toBeUndefined()
  })

  it('says why it cannot start where the number is not to be had', async () => {
    jobs = [deleted({ done: 20, failed: 4 })]
    const answer = api.getMockImplementation()
    api.mockImplementation((route, options) =>
      route.path === '/admin/bulk-jobs/j1'
        ? Promise.reject(new ApiError(0, 'raw', 'NETWORK', true))
        : (answer?.(route, options) ?? Promise.resolve()),
    )
    await page()
    button(en['bulkJob.undo'])?.click()
    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    expect(currentQuestion()).toBeNull()
    expect(sent()).toEqual([])
    await vi.waitFor(() => expect(button(en['bulkJob.undo'])?.getAttribute('aria-busy')).not.toBe('true'))
  })

  it('starts at once where the list showed that nothing was published, and keeps the names of the entries', async () => {
    useBulkJobs().note(deleted(), { names: { a: 'Harbour' }, live: 0 })
    await page()
    button(en['bulkJob.undo'])?.click()
    await vi.waitFor(() => expect(notice()).toContain('Restore: 0 of 24.'))
    expect(currentQuestion()).toBeNull()
    expect(sent()[0]?.body).not.toHaveProperty('query')
    expect(useBulkJobs().origin('j2')).toEqual({ names: { a: 'Harbour' }, documents: { a: 'a' } })
  })

  it('says why the undo did not start, and keeps the job', async () => {
    useBulkJobs().note(deleted(), { names: {}, live: 0 })
    start = () => {
      throw new ApiError(409, 'raw', 'CONFLICT', false, undefined, 'bulk.start', { reason: 'too-many-jobs' })
    }
    await page()
    button(en['bulkJob.undo'])?.click()
    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    expect(fixOf(useToast().items[0]?.message ?? '')).toBe(en['reason.bulk.too-many-jobs.fix'])
    expect(notice()).toContain('24 entries from “Pages” moved to the trash.')
  })

  it('names the delete where the text beside it is about its end and not about what it did', async () => {
    jobs = [deleted({ state: 'stopped', done: 20, open: 4 })]
    await page()
    expect(button(en['bulkJob.undoDelete'])).toBeDefined()
    expect(button(en['bulkJob.undo'])).toBeUndefined()
  })

  it('is offered in the result and in the list of jobs, and closes the dialog once it runs', async () => {
    jobs = [deleted({ state: 'cancelled', done: 20, open: 4 }), restoring]
    useBulkJobs().note(jobs[0] ?? deleted(), { names: {}, live: 0 })
    await page()
    await vi.waitFor(() => expect(button(en['bulkJob.showAll'])).toBeDefined())
    button(en['bulkJob.showAll'])?.click()
    const row = () => document.querySelector('.bulk-jobs__row')
    await vi.waitFor(() => expect(row()?.textContent).toContain(en['bulkJob.undoDelete']))
    expect(button(en['bulkJob.undo'])).toBeUndefined()
    button(en['bulkJob.showResult'])?.click()
    await vi.waitFor(() => expect(row()).toBeNull())
    await vi.waitFor(() => expect(button(en['bulkJob.runRest'])).toBeDefined())
    const undo = button(en['bulkJob.undoDelete'])
    expect(undo?.closest('[role="dialog"]')).not.toBeNull()
    start = () => ({ ...restoring, id: 'j3' })
    undo?.click()
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())
    expect(jobs.map(({ id }) => id)).toEqual(['j3', 'j2'])
  })
})
