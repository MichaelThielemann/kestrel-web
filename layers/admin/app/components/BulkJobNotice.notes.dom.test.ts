import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, BulkJob } from '#kestrel-admin/types/api'
import { clearBulkJobs } from '../composables/useBulkJobs'
import { useSchema } from '../composables/useSchema'
import { useToast } from '../composables/useToast'
import BulkJobNotice from './BulkJobNotice.vue'

type Options = { query?: { limit?: number } }
const { api } = vi.hoisted(() => ({
  api: vi.fn<(route: { method: string; path: string }, options?: Options) => Promise<unknown>>(),
}))
vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => api }))

const restored: BulkJob = {
  id: 'j1',
  action: 'restore',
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
}
const gap = { gaps: [{ locale: 'en', paths: ['/title'], total: 1 }], total: 1 }
let jobs: BulkJob[] = []
let notes: Record<string, unknown> = {}

beforeEach(() => {
  jobs = [restored]
  notes = {}
  const get = (path: string) => ({ method: 'GET', path })
  const pages = {
    name: 'pages',
    mode: 'multi',
    fields: { title: { type: 'text' } },
    label: { plural: { en: 'Pages' } },
    capabilities: { readAny: get('/admin/pages/:id') },
  }
  const capabilities = {
    listBulkJobs: get('/admin/bulk-jobs'),
    readBulkJob: get('/admin/bulk-jobs/:id'),
    removeBulkJob: { method: 'DELETE', path: '/admin/bulk-jobs/:id' },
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
  api.mockImplementation(({ method, path }) =>
    Promise.resolve().then(() => {
      const id = path.split('/').pop()
      if (path === '/admin/bulk-jobs') return { items: jobs, total: jobs.length }
      if (method === 'DELETE') {
        jobs = []
        return { id }
      }
      if (path.startsWith('/admin/pages/')) return { id, title: `Entry ${id ?? ''}` }
      return {
        ...restored,
        failures: { items: [], total: 0 },
        left: { items: [], total: 0 },
        corrected: { items: [], total: 0 },
        ...notes,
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
const notice = () => document.querySelector('.bulk-notice')
const textOf = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
const removals = () => api.mock.calls.filter(([{ method }]) => method === 'DELETE').length
async function page() {
  const wrapper = await mountSuspended(BulkJobNotice, { attachTo: document.body })
  unmount = () => wrapper.unmount()
}

describe('the notice of a restore in which some entries were refused', () => {
  it('names those that need a look as well, in the line and in what screen readers hear', async () => {
    jobs = [{ ...restored, state: 'running', done: 3, open: 21, expiresAt: undefined }]
    await page()
    await vi.waitFor(() => expect(textOf(notice())).toContain('3 of 24'))
    notes = { done: 23, failed: 1, incomplete: { items: [{ id: 't-a', documentId: 'a', _incomplete: gap }], total: 1 } }
    jobs = [{ ...restored, done: 23, failed: 1 }]
    window.dispatchEvent(new Event('focus'))
    const said = `23 entries in “Pages” restored, 1 with errors. ${en['trash.problems.empty']}`
    await vi.waitFor(() => expect(textOf(notice())).toContain(said))
    await vi.waitFor(() => expect([...document.querySelectorAll('[role="status"]')].map(textOf)).toContain(said))
  })
})

describe('the notice of a restore in which every entry came back', () => {
  it('stays with its result where some need a look, and goes for good once that was opened', async () => {
    notes = { incomplete: { items: [{ id: 't-a', documentId: 'a', _incomplete: gap }], total: 1 } }
    await page()
    await vi.waitFor(() =>
      expect(textOf(notice())).toContain(`24 entries in “Pages” restored. ${en['trash.problems.empty']}`),
    )
    expect(useToast().items).toEqual([])
    expect(removals()).toBe(0)

    button(en['bulkJob.showResult'])?.click()
    await vi.waitFor(() => expect(textOf(document.querySelector('[role="dialog"]'))).toContain('Entry a'))
    expect(document.querySelector('[role="dialog"] a')?.getAttribute('href')).toBe('/admin/pages/a?locale=en')
    button(en['common.close'])?.click()
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())
    expect(textOf(notice())).toContain(en['trash.problems.empty'])
    expect(removals()).toBe(0)
    document.querySelector<HTMLButtonElement>(`button[aria-label="${en['transfer.notice.dismiss']}"]`)?.click()
    await vi.waitFor(() => expect(removals()).toBe(1))
  })

  it('comes back with those that need a look where only a later answer names them', async () => {
    notes = { incomplete: { items: [{ id: 't-a', documentId: 'a', _incomplete: gap }], total: 1 } }
    const own = api.getMockImplementation()!
    api.mockImplementation((route, options) =>
      options?.query?.limit === 1 ? Promise.reject(new ApiError(503, 'busy', 'TRANSIENT', true)) : own(route, options),
    )
    await page()
    await vi.waitFor(
      () => expect(textOf(notice())).toContain(`24 entries in “Pages” restored. ${en['trash.problems.empty']}`),
      { timeout: 5000 },
    )
    expect(useToast().items.map((toast) => toast.message)).toEqual(['24 entries in “Pages” restored'])
    expect(textOf(document.querySelector('.ui-live-status'))).toContain(en['trash.problems.empty'])
    expect(removals()).toBe(0)
  })

  it('names what was corrected in the result, below those that need a look', async () => {
    const items = Array.from({ length: 50 }, (_, i) => ({
      id: `t${i}`,
      _corrected: { corrections: [{ path: '/title', changes: ['control-characters'], removed: ['U+0000'] }], total: 1 },
    }))
    notes = {
      incomplete: { items: [{ id: 't-a', documentId: 'a', _incomplete: gap }], total: 1 },
      corrected: { items, total: 80 },
    }
    await page()
    await vi.waitFor(() => expect(button(en['bulkJob.showResult'])).toBeDefined())
    button(en['bulkJob.showResult'])?.click()
    await vi.waitFor(() =>
      expect(textOf(document.querySelector('[role="dialog"]'))).toContain(en['corrections.restoreLead']),
    )
    const said = textOf(document.querySelector('[role="dialog"]'))
    expect(said.indexOf(en['trash.problems.empty'])).toBeLessThan(said.indexOf(en['corrections.restoreLead']))
    document.querySelector<HTMLButtonElement>(`button[aria-label="${en['transfer.notice.dismiss']}"]`)?.click()
    await vi.waitFor(() => expect(removals()).toBe(1))
  })

  it('ends in a toast where none does', async () => {
    await page()
    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => toast.message)).toEqual(['24 entries in “Pages” restored']),
    )
    expect(removals()).toBe(1)
    expect(notice()).toBeNull()
  })
})
