import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { sharedRecordList } from '../utils/record-lists'
import { clearBulkJobs, useBulkJobs, type BulkJobs } from './useBulkJobs'
import { useToast } from './useToast'

const { api } = vi.hoisted(() => ({
  api: vi.fn<(route: { path: string }, options?: { background?: boolean }) => Promise<unknown>>(),
}))

vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => api }))
vi.mock('#kestrel-admin/composables/useCapabilities', () => ({
  useCapabilities: () => ({
    has: () => true,
    route: (name: string, params?: { id: string }) => ({
      method: 'POST',
      path: params ? `${name}/${params.id}` : name,
    }),
  }),
}))

const job = (over: Partial<BulkJob> = {}): BulkJob => ({
  id: 'j1',
  action: 'publish',
  collection: 'pages',
  body: {},
  query: {},
  total: 25,
  done: 10,
  failed: 0,
  open: 15,
  retryable: 0,
  state: 'running',
  ...over,
})
const failed = job({ state: 'finished', done: 22, failed: 3, open: 0, retryable: 1, expiresAt: 9 })
const refused = { ...failed, retryable: 0 }
const stopped = job({ state: 'stopped', stop: { code: 'right-withdrawn', message: '', fix: '' } })

let jobs: BulkJobs
let unmount = () => {}

beforeEach(async () => {
  api.mockReset()
  const host = await mountSuspended(
    defineComponent({
      setup: () => {
        jobs = useBulkJobs()
        return () => h('div')
      },
    }),
  )
  unmount = () => host.unmount()
})

afterEach(() => {
  unmount()
  clearBulkJobs()
  localStorage.clear()
  useToast().clear()
})

const ids = (list: readonly BulkJob[]) => list.map((entry) => entry.id)

describe('the jobs of the account', () => {
  it('are asked for without counting as activity', async () => {
    api.mockResolvedValue({ items: [job()], total: 1 })
    expect(await jobs.read()).toEqual([job()])
    expect(api).toHaveBeenCalledExactlyOnceWith(
      { method: 'POST', path: 'listBulkJobs' },
      { query: { limit: 100 }, background: true },
    )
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
    const loads = () => {
      void sharedRecordList('pages', load).records
      return load.mock.calls.length
    }
    jobs.apply([job()])
    expect(loads()).toBe(1)
    jobs.apply([job()])
    expect(loads()).toBe(1)
    jobs.apply([job({ done: 11, open: 14 })])
    expect(loads()).toBe(2)
  })
})

describe('the entries of an ended job the server did not run', () => {
  const ended = job({ id: 'j2', state: 'finished', done: 22, failed: 3, open: 0, retryable: 1, expiresAt: 9 })
  const reads = () => api.mock.calls.filter(([route]) => route.path === 'readBulkJob/j2').length

  it('are counted once, and the list does not wait for the count', async () => {
    api.mockImplementation((route) =>
      route.path === 'listBulkJobs' ? Promise.resolve({ items: [job(), ended], total: 2 }) : new Promise(() => {}),
    )
    expect(await jobs.read()).toHaveLength(2)
    expect(await jobs.read()).toHaveLength(2)
    expect(reads()).toBe(1)
  })

  it('are not counted again after the server moved the expiry of the job', async () => {
    let expiresAt = 9
    api.mockImplementation((route) =>
      Promise.resolve(
        route.path === 'listBulkJobs'
          ? { items: [{ ...ended, expiresAt: expiresAt++ }], total: 1 }
          : { ...ended, failures: { items: [], total: 0 } },
      ),
    )
    jobs.apply(await jobs.read())
    await new Promise((resolve) => setTimeout(resolve))
    jobs.apply(await jobs.read())
    expect(reads()).toBe(1)
  })
})

describe('a restore that ended with every entry done', () => {
  const restored = job({ id: 'j3', action: 'restore', state: 'finished', done: 25, open: 0, expiresAt: 9 })
  const reads = () => api.mock.calls.filter(([route]) => route.path === 'readBulkJob/j3').length
  const lists = (found: unknown) => {
    api.mockImplementation((route) =>
      route.path === 'listBulkJobs'
        ? Promise.resolve({ items: [job(), restored], total: 2 })
        : Promise.resolve().then(() => found),
    )
  }

  it('is listed with how many entries need a look, which is read once', async () => {
    lists({ ...restored, incomplete: { items: [], total: 3 } })
    for (let n = 0; n < 2; n += 1) {
      const listed = await jobs.read()
      jobs.apply(listed)
      expect(listed.map((entry) => entry.notes)).toEqual([undefined, { incomplete: 3, unoffered: 0 }])
    }
    expect(reads()).toBe(1)
    expect(api).toHaveBeenCalledWith(
      { method: 'POST', path: 'readBulkJob/j3' },
      { query: { limit: 1 }, background: true },
    )
  })

  it('is listed with them as well where some entries were refused or left', async () => {
    const partly = [
      { failed: 1, done: 24, open: 0 },
      { state: 'cancelled', done: 10, open: 15 },
    ]
    for (const over of partly) {
      clearBulkJobs()
      const ended = { ...restored, ...over }
      api.mockImplementation((route) =>
        Promise.resolve(
          route.path === 'listBulkJobs'
            ? { items: [ended], total: 1 }
            : { ...ended, failures: { items: [], total: 0 }, incomplete: { items: [], total: 2 } },
        ),
      )
      expect((await jobs.read()).map((entry) => entry.notes)).toEqual([{ incomplete: 2, unoffered: 0 }])
    }
  })

  it('is listed as not known where that cannot be read, and is asked for again', async () => {
    lists(Promise.reject(new ApiError(503, 'busy', 'TRANSIENT', true)))
    jobs.apply(await jobs.read())
    expect(jobs.jobs.value.map((entry) => entry.notes)).toEqual([undefined, null])
    lists({ ...restored, unoffered: { items: [], total: 1 } })
    jobs.apply(await jobs.read())
    expect(jobs.jobs.value.map((entry) => entry.notes)).toEqual([undefined, { incomplete: 0, unoffered: 1 }])
  })

  it('stays on the server until its result was opened, and goes then', async () => {
    const noted = { ...restored, notes: { incomplete: 1, unoffered: 0 } }
    jobs.apply([noted])
    await jobs.close(noted)
    expect(api).not.toHaveBeenCalled()
    jobs.markSeen(noted)
    api.mockResolvedValue(restored)
    await jobs.close(noted)
    expect(api.mock.calls.map(([route]) => route.path)).toEqual(['readBulkJob/j3', 'removeBulkJob/j3'])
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

  it.each([
    ['entries that can be tried again', failed],
    ['entries it did not reach', stopped],
  ])('only hides one with %s, also after its result was opened', async (_case, ended) => {
    jobs.apply([ended])
    jobs.markSeen(ended)
    await jobs.close(ended)
    expect(api).not.toHaveBeenCalled()
    expect(ids(jobs.shown.value)).toEqual([])
    expect(ids(jobs.jobs.value)).toEqual(['j1'])
  })

  it('removes a job whose result was opened and of which nothing can be tried again', async () => {
    api.mockResolvedValue(refused)
    jobs.apply([refused])
    jobs.markSeen(refused)
    await jobs.close(refused)
    expect(api.mock.calls.map(([route]) => route.path)).toEqual(['readBulkJob/j1', 'removeBulkJob/j1'])
    expect(api.mock.calls.every(([, options]) => options?.background === true)).toBe(true)
    jobs.apply([refused])
    expect(ids(jobs.jobs.value)).toEqual([])
  })

  it('shows a job again that ran again elsewhere since its result was opened, and removes nothing', async () => {
    api.mockResolvedValue({ ...refused, expiresAt: 20 })
    jobs.apply([refused])
    jobs.markSeen(refused)
    await jobs.close(refused)
    expect(api).toHaveBeenCalledOnce()
    expect(ids(jobs.shown.value)).toEqual(['j1'])
  })

  it.each([
    ['ran again', [job(), { ...refused, expiresAt: 20 }]],
    ['ended with other counts', [{ ...refused, done: 21, failed: 4 }]],
  ])('forgets that the result was opened once the job %s', async (_case, listed) => {
    jobs.apply([refused])
    jobs.markSeen(refused)
    for (const entry of listed) jobs.apply([entry])
    await jobs.close(boundaryCast(jobs.jobs.value[0], 'host'))
    expect(api).not.toHaveBeenCalled()
  })

  it('shows a hidden job again when it runs again', async () => {
    jobs.apply([job()])
    await jobs.close(job())
    jobs.apply([stopped])
    expect(ids(jobs.shown.value)).toEqual(['j1'])
    api.mockResolvedValue(job())
    await jobs.retry(stopped)
    expect(ids(jobs.shown.value)).toEqual(['j1'])

    jobs.apply([failed])
    await jobs.close(failed)
    api.mockResolvedValue(job())
    await jobs.retry(failed)
    jobs.apply([failed])
    expect(ids(jobs.shown.value)).toEqual(['j1'])
  })

  it('shows one again that ran again elsewhere and ended with the same counts', async () => {
    jobs.apply([failed])
    await jobs.close(failed)
    jobs.apply([failed])
    expect(ids(jobs.shown.value)).toEqual([])
    jobs.apply([{ ...failed, expiresAt: 20 }])
    expect(ids(jobs.shown.value)).toEqual(['j1'])
  })

  it('keeps nothing of it in the browser, so that a page loaded later shows it', async () => {
    jobs.apply([failed, job({ id: 'j2' })])
    await jobs.close(failed)
    await jobs.close(job({ id: 'j2' }))
    expect(ids(jobs.shown.value)).toEqual([])
    expect(localStorage).toHaveLength(0)
  })
})

describe('taking a job off that has entries left', () => {
  it('removes it on the server, as something the person did', async () => {
    api.mockResolvedValue(failed)
    jobs.apply([failed])
    const taken = jobs.discard(failed)
    expect(jobs.requested('j1')).toBe('remove')
    await taken
    expect(api.mock.calls.map(([route]) => route.path)).toEqual(['readBulkJob/j1', 'removeBulkJob/j1'])
    expect(api.mock.calls.some(([, options]) => options?.background === true)).toBe(false)
    expect(ids(jobs.jobs.value)).toEqual([])
    jobs.apply([failed])
    expect(ids(jobs.jobs.value)).toEqual([])
    expect(useToast().items).toHaveLength(0)
  })

  it('keeps one that ran again elsewhere, as it is now', async () => {
    api.mockResolvedValue({ ...failed, expiresAt: 20 })
    jobs.apply([failed])
    await jobs.discard(failed)
    expect(api).toHaveBeenCalledOnce()
    expect(jobs.jobs.value.map((entry) => entry.expiresAt)).toEqual([20])
  })

  it('does not claim the job stayed where the answer to removing it is lost', async () => {
    api.mockImplementation((route) =>
      route.path.startsWith('removeBulkJob')
        ? Promise.reject(
            new ApiError(0, 'no answer', 'INTERNAL', true, undefined, undefined, undefined, { reached: false }),
          )
        : Promise.resolve(failed),
    )
    jobs.apply([failed])
    await jobs.discard(failed)
    expect(ids(jobs.shown.value)).toEqual(['j1'])
    const said = JSON.stringify(useToast().items.map((item) => item.message))
    expect(said).toContain(en['bulkJob.removeUnknown'])
    expect(said).not.toContain(en['bulkJob.removeFailed'])
    expect(said).toContain(en['error.unreached.fix'])
  })

  it('says the job stayed where the request never got as far as removing it', async () => {
    api.mockRejectedValue(
      new ApiError(0, 'no answer', 'INTERNAL', true, undefined, undefined, undefined, { reached: false }),
    )
    jobs.apply([failed])
    await jobs.discard(failed)
    expect(JSON.stringify(useToast().items.map((item) => item.message))).toContain(en['bulkJob.removeFailed'])
  })

  it('keeps it and says why where the server does not remove it', async () => {
    api.mockRejectedValue(new ApiError(500, 'boom', 'INTERNAL'))
    jobs.apply([failed])
    await jobs.discard(failed)
    expect(ids(jobs.shown.value)).toEqual(['j1'])
    expect(useToast().items.map((item) => item.message)).toEqual([
      expect.objectContaining({
        message: `The job was not deleted. ${en['reason.serverError']}`,
        fix: en['reason.details.editor'],
      }),
    ])
  })
})

describe('a request about a job', () => {
  it('is under way until the server has answered, and is sent once', async () => {
    let answer: (value: BulkJob) => void = () => undefined
    api.mockReturnValue(
      new Promise<BulkJob>((resolve) => {
        answer = resolve
      }),
    )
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
    api.mockRejectedValue(
      new ApiError(409, 'the job has ended', 'CONFLICT', false, undefined, 'bulk.cancel', { reason: 'ended' }),
    )
    jobs.apply([job()])
    await jobs.cancel(job())
    expect(useToast().items).toHaveLength(1)
    expect(JSON.stringify(useToast().items[0]?.message)).toContain('The job has already ended.')
    expect(jobs.changes.value).toBe(1)
  })

  it.each([
    [
      'a refusal as a warning',
      new ApiError(409, 'raw', 'CONFLICT', false, undefined, 'bulk.retry', { reason: 'too-many-jobs' }),
      'warning',
    ],
    ['a failure as an error', new ApiError(500, 'boom', 'INTERNAL'), 'error'],
  ])('toasts %s', async (_case, error, tone) => {
    api.mockRejectedValue(error)
    await jobs.retry(stopped)
    expect(useToast().items.map((item) => item.type)).toEqual([tone])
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
    jobs.apply([refused])
    jobs.markSeen(refused)
    await jobs.retry(refused)
    api.mockClear()
    jobs.apply([refused])
    await jobs.close(refused)
    expect(api).not.toHaveBeenCalled()
  })
})
