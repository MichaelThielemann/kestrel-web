import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { sharedRecordList } from '../utils/record-lists'
import { clearBulkJobs, useBulkJobs, type BulkJobs } from './useBulkJobs'
import { useToast } from './useToast'

const { api } = vi.hoisted(() => ({ api: vi.fn() }))

vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => api }))
vi.mock('#kestrel-admin/composables/useCapabilities', () => ({
  useCapabilities: () => ({ has: () => true, route: (name: string, params?: { id: string }) => ({ method: 'POST', path: params ? `${name}/${params.id}` : name }) }),
}))

const job = (over: Partial<BulkJob> = {}): BulkJob => ({ id: 'j1', action: 'publish', collection: 'pages', total: 25, done: 10, failed: 0, open: 15, retryable: 0, state: 'running', ...over })
const failed = job({ state: 'finished', done: 22, failed: 3, open: 0, retryable: 1, expiresAt: 9 })

let jobs: BulkJobs
let unmount = () => {}

beforeEach(async () => {
  api.mockReset()
  const host = await mountSuspended(defineComponent({ setup: () => { jobs = useBulkJobs(); return () => h('div') } }))
  unmount = () => host.unmount()
})

afterEach(() => {
  unmount()
  clearBulkJobs()
  useToast().clear()
})

const ids = (list: readonly BulkJob[]) => list.map((entry) => entry.id)

describe('the jobs of the account', () => {
  it('are asked for without counting as activity', async () => {
    api.mockResolvedValue({ items: [job()], total: 1 })
    expect(await jobs.read()).toEqual([job()])
    expect(api).toHaveBeenCalledExactlyOnceWith({ method: 'POST', path: 'listBulkJobs' }, { query: { limit: 100 }, background: true })
  })

  it('show a started one first and an answered one in its place', () => {
    jobs.apply([job({ id: 'old', state: 'stopped' })])
    jobs.note(job())
    expect(ids(jobs.jobs.value)).toEqual(['j1', 'old'])
    jobs.note(job({ id: 'old', state: 'running' }))
    expect(jobs.jobs.value.map((entry) => `${entry.id} ${entry.state}`)).toEqual(['j1 running', 'old running'])
    expect(jobs.changes.value).toBe(2)
  })

  it('empty the record lists of the pickers when entries were done', () => {
    const load = vi.fn(() => Promise.resolve([]))
    const loads = () => { void sharedRecordList('pages', load).records; return load.mock.calls.length }
    jobs.apply([job()])
    expect(loads()).toBe(1)
    jobs.apply([job()])
    expect(loads()).toBe(1)
    jobs.apply([job({ done: 11, open: 14 })])
    expect(loads()).toBe(2)
  })
})

describe('closing the notice of a job', () => {
  it('hides a running one until its state changes', async () => {
    jobs.apply([job()])
    await jobs.close(job())
    expect(ids(jobs.shown.value)).toEqual([])
    jobs.apply([job({ done: 12, open: 13 })])
    expect(ids(jobs.shown.value)).toEqual([])
    jobs.apply([failed])
    expect(ids(jobs.shown.value)).toEqual(['j1'])
    expect(api).not.toHaveBeenCalled()
  })

  it('keeps failures nobody has looked at on the server', async () => {
    jobs.apply([failed])
    await jobs.close(failed)
    expect(api).not.toHaveBeenCalled()
    expect(ids(jobs.shown.value)).toEqual([])
    expect(ids(jobs.jobs.value)).toEqual(['j1'])
  })

  it('removes a job whose result was opened', async () => {
    api.mockResolvedValue({ id: 'j1' })
    jobs.apply([failed])
    jobs.markSeen('j1')
    await jobs.close(failed)
    expect(api).toHaveBeenCalledExactlyOnceWith({ method: 'POST', path: 'removeBulkJob/j1' }, { background: true })
    jobs.apply([failed])
    expect(ids(jobs.jobs.value)).toEqual([])
  })
})

describe('a request about a job', () => {
  it('is under way until the server has answered, and is sent once', async () => {
    let answer: (value: BulkJob) => void = () => undefined
    api.mockReturnValue(new Promise<BulkJob>((resolve) => { answer = resolve }))
    jobs.apply([job()])
    const sent = jobs.cancel(job())
    void jobs.cancel(job())
    expect(jobs.requested('j1')).toBe('cancel')
    answer(job({ state: 'cancelling' }))
    await sent
    expect(api).toHaveBeenCalledTimes(1)
    expect(jobs.requested('j1')).toBeUndefined()
    expect(jobs.jobs.value[0]?.state).toBe('cancelling')
  })

  it('tells why it was refused, and asks for the state again', async () => {
    api.mockRejectedValue(new ApiError(409, 'the job has ended', 'CONFLICT', false, undefined, 'bulk.cancel', { reason: 'ended' }))
    jobs.apply([job()])
    await jobs.cancel(job())
    expect(useToast().items).toHaveLength(1)
    expect(JSON.stringify(useToast().items[0]?.message)).toContain('The job has already ended.')
    expect(jobs.changes.value).toBe(1)
  })

  it('drops a job the server no longer has', async () => {
    api.mockRejectedValue(new ApiError(404, 'no such job', 'NOT_FOUND'))
    jobs.apply([failed])
    await jobs.retry(failed)
    expect(jobs.jobs.value).toEqual([])
    expect(useToast().items).toHaveLength(0)
  })

  it('makes the result of a repeated job new again', async () => {
    api.mockResolvedValue(job({ done: 22, failed: 2, open: 1, retryable: 0 }))
    jobs.apply([failed])
    jobs.markSeen('j1')
    await jobs.retry(failed)
    api.mockClear()
    jobs.apply([failed])
    await jobs.close(failed)
    expect(api).not.toHaveBeenCalled()
  })
})
