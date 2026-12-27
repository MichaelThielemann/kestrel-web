import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { clearBulkJobs, useBulkJobs, type BulkJobs } from './useBulkJobs'
import { useJobReload } from './useJobReload'

vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => vi.fn() }))

const job = (over: Partial<BulkJob> = {}): BulkJob => ({
  id: 'j1',
  action: 'publish',
  collection: 'pages',
  body: {},
  query: {},
  total: 30,
  done: 0,
  failed: 0,
  open: 30,
  retryable: 0,
  state: 'running',
  ...over,
})

const holding = ref(false)
const reload = vi.fn<(ended: boolean) => Promise<boolean>>(() => Promise.resolve(true))
let jobs: BulkJobs
let unmount = () => {}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  holding.value = false
  reload.mockClear()
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        jobs = useBulkJobs()
        useJobReload({ collection: () => 'pages', holding: () => holding.value, reload })
        return () => h('div')
      },
    }),
  )
  unmount = () => wrapper.unmount()
})
afterEach(() => {
  unmount()
  clearBulkJobs()
  vi.useRealTimers()
})

const later = (ms: number) => vi.advanceTimersByTimeAsync(ms)
async function listed(...now: BulkJob[]) {
  jobs.apply(now)
  await later(0)
}

describe('useJobReload', () => {
  it('reloads as entries are done, at most every five seconds, and at once when the job has ended', async () => {
    await listed(job())
    expect(reload).not.toHaveBeenCalled()
    await listed(job({ done: 5 }))
    expect(reload.mock.calls).toEqual([[false]])
    await listed(job({ done: 9 }))
    await listed(job({ done: 12 }))
    expect(reload).toHaveBeenCalledTimes(1)
    await later(5000)
    expect(reload).toHaveBeenCalledTimes(2)
    await listed(job({ done: 30, state: 'finished', expiresAt: 5 }))
    expect(reload.mock.calls.at(-1)).toEqual([true])
    await later(20_000)
    expect(reload).toHaveBeenCalledTimes(3)
  })

  it('counts a job as ended that is no longer listed', async () => {
    await listed(job())
    await listed()
    expect(reload.mock.calls).toEqual([[true]])
  })

  it('leaves the list alone for a job of another collection and for one that ended before', async () => {
    await listed(job({ collection: 'news' }), job({ id: 'j2', state: 'cancelled', done: 2, expiresAt: 5 }))
    await listed(job({ collection: 'news', done: 9 }), job({ id: 'j2', state: 'cancelled', done: 2, expiresAt: 5 }))
    expect(reload).not.toHaveBeenCalled()
  })

  it('waits while the person is choosing entries, then reloads once', async () => {
    await listed(job())
    holding.value = true
    await listed(job({ done: 5 }))
    await listed(job({ done: 30, state: 'finished', expiresAt: 5 }))
    await later(20_000)
    expect(reload).not.toHaveBeenCalled()
    holding.value = false
    await later(0)
    expect(reload.mock.calls).toEqual([[true]])
  })

  it('stays due after a reload whose answer was not used', async () => {
    reload.mockImplementationOnce(() => {
      holding.value = true
      return Promise.resolve(false)
    })
    await listed(job())
    await listed(job({ done: 30, state: 'finished', expiresAt: 5 }))
    await later(20_000)
    expect(reload.mock.calls).toEqual([[true]])
    holding.value = false
    await later(0)
    expect(reload.mock.calls).toEqual([[true], [true]])
  })

  it('does not start a reload while one runs', async () => {
    let answer = () => {}
    reload.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve(true)
        }),
    )
    await listed(job())
    await listed(job({ done: 5 }))
    await listed(job({ done: 30, state: 'finished', expiresAt: 5 }))
    await later(20_000)
    expect(reload).toHaveBeenCalledTimes(1)
    answer()
    await later(0)
    expect(reload.mock.calls).toEqual([[false], [true]])
  })
})
