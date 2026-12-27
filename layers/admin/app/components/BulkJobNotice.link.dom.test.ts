import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRoute, useRouter } from '#imports'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { AdminSchema, BulkJob } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { clearBulkJobs } from '../composables/useBulkJobs'
import { useSchema } from '../composables/useSchema'
import { useToast } from '../composables/useToast'
import { messageOf } from '../utils/display-text'
import BulkJobNotice from './BulkJobNotice.vue'

const { api } = vi.hoisted(() => ({ api: vi.fn<(route: { path: string }) => Promise<unknown>>() }))
vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => api }))

const halted: BulkJob = {
  id: 'j1',
  action: 'publish',
  collection: 'pages',
  body: {},
  query: {},
  total: 24,
  done: 20,
  failed: 0,
  open: 4,
  retryable: 0,
  state: 'stopped',
  stop: { code: 'right-withdrawn', message: 'raw', fix: 'raw' },
  expiresAt: 5,
}
let detail: () => unknown

beforeEach(() => {
  detail = () => ({ ...halted, failures: { items: [], total: 0 }, left: { items: [], total: 0 } })
  const get = (path: string) => ({ method: 'GET', path })
  const pages = { name: 'pages', mode: 'multi', capabilities: {}, fields: {}, label: { plural: { en: 'Pages' } } }
  useState('kestrel-schema').value = {
    schema: boundaryCast<AdminSchema>(
      {
        locales: { all: ['en'], primary: 'en', prefixPrimary: false },
        collections: [pages],
        features: ['bulk'],
        capabilities: { listBulkJobs: get('/admin/bulk-jobs'), readBulkJob: get('/admin/bulk-jobs/:id') },
      },
      'json',
    ),
    error: null,
    generation: 0,
  }
  api.mockReset()
  api.mockImplementation(({ path }) =>
    Promise.resolve().then(() => (path === '/admin/bulk-jobs' ? { items: [halted], total: 1 } : detail())),
  )
})
let unmount = () => {}
afterEach(async () => {
  unmount()
  clearBulkJobs()
  useToast().clear()
  useSchema().clear()
  await useRouter().replace('/')
})

const dialog = () => document.querySelector('[role="dialog"]')
async function page(route: string) {
  const wrapper = await mountSuspended(BulkJobNotice, { route, attachTo: document.body })
  unmount = () => wrapper.unmount()
}

describe('a link to the result of a job', () => {
  it('opens the result over the page and leaves the address without it', async () => {
    await page('/?locale=en&job=j1')
    await vi.waitFor(() => expect(dialog()?.textContent).toContain(en['reason.bulkStop.right-withdrawn']))
    expect(useRoute().query).toEqual({ locale: 'en' })
  })

  it('opens it also from a page that is open already', async () => {
    await page('/')
    await useRouter().push('/?job=j1')
    await vi.waitFor(() => expect(dialog()).not.toBeNull())
    expect(useRoute().query).toEqual({})
  })

  it('says that the result is not there any more, until that is closed', async () => {
    const warning = vi.spyOn(useToast(), 'warning')
    detail = () => {
      throw new ApiError(404, 'no such job', 'NOT_FOUND')
    }
    await page('/?job=j9')
    await vi.waitFor(() =>
      expect(useToast().items.map((toast) => [toast.type, messageOf(toast.message)])).toEqual([
        ['warning', en['bulkJob.gone']],
      ]),
    )
    expect(warning).toHaveBeenCalledWith(en['bulkJob.gone'], 0)
    warning.mockRestore()
    expect(dialog()).toBeNull()
  })

  it('says that the result could not be read', async () => {
    detail = () => {
      throw new ApiError(500, 'boom', 'INTERNAL')
    }
    await page('/?job=j1')
    await vi.waitFor(() => expect(useToast().items).toHaveLength(1))
    expect(useToast().items[0]?.type).toBe('error')
    expect(messageOf(useToast().items[0]?.message ?? '')).toContain(en['bulkJob.resultFailed'])
  })
})
