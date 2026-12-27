import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { boundaryCast } from '#kestrel/cast'
import { en } from '#kestrel-admin/i18n/en'
import type { TransferJob } from '#kestrel-admin/types/api'
import { ApiError } from '#kestrel-core/app/utils/api-error'
import { useTransferTracker } from '../composables/useTransferTracker'
import TransferNotice from './TransferNotice.vue'
import BulkBar from './ui/BulkBar.vue'

const { api } = vi.hoisted(() => ({ api: vi.fn() }))

vi.mock('#kestrel-admin/composables/useAdminApi', () => ({ useAdminApi: () => api }))
vi.mock('#kestrel-admin/composables/useCapabilities', () => ({
  useCapabilities: () => ({
    has: (name: string) => name === 'readRunningTransferExports',
    route: (name: string) => ({ method: 'GET', path: name }),
  }),
}))

const exporting = { items: [{ id: 'e1', kind: 'export', phase: 'packing', createdAt: 1, mine: false }], total: 1 }
const refused = (status: number) => new ApiError(status, 'Refused', 'REFUSED', status >= 500)

let hidden = false
function setHidden(value: boolean) {
  hidden = value
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden)
  api.mockReset()
})

afterEach(() => {
  hidden = false
  vi.useRealTimers()
  vi.restoreAllMocks()
  useTransferTracker().track(null)
})

const later = (ms: number) => vi.advanceTimersByTimeAsync(ms)

describe('TransferNotice after a failed read', () => {
  it('asks again and then shows the running job, without a navigation', async () => {
    api.mockRejectedValueOnce(refused(503)).mockResolvedValue(exporting)
    const wrapper = await mountSuspended(TransferNotice)
    await later(5000)
    expect(wrapper.text()).toContain(en['transfer.notice.packing'])
    wrapper.unmount()
  })

  it('keeps showing the own transfer', async () => {
    useTransferTracker().job.value = boundaryCast<TransferJob>(JSON.parse('{"phase":"importing"}'), 'json')
    api.mockRejectedValue(refused(503))
    const wrapper = await mountSuspended(TransferNotice)
    await later(100)
    expect(wrapper.text()).toContain(en['transfer.notice.importing'])
    wrapper.unmount()
  })

  it('asks ever more rarely, but at least every five minutes', async () => {
    const at: number[] = []
    api.mockImplementation(() => {
      at.push(Date.now())
      return Promise.reject(refused(503))
    })
    const wrapper = await mountSuspended(TransferNotice)
    await later(40 * 60_000)
    const gaps = at.slice(1).map((time, i) => time - (at[i] ?? 0))
    expect(gaps.slice(0, 4)).toEqual([5000, 10_000, 20_000, 40_000])
    expect(Math.max(...gaps)).toBe(300_000)
    expect(gaps.at(-1)).toBe(300_000)
    wrapper.unmount()
  })

  it.each([401, 403])('does not ask again after a %i', async (status) => {
    api.mockRejectedValue(refused(status))
    const wrapper = await mountSuspended(TransferNotice)
    await later(10 * 60_000)
    setHidden(true)
    setHidden(false)
    await later(10 * 60_000)
    expect(api).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it.each([
    ['after a failure', () => api.mockRejectedValue(refused(503))],
    ['while a job runs', () => api.mockResolvedValue(exporting)],
  ])('asks nothing while the tab is hidden %s, and again once it shows', async (_case, answer) => {
    answer()
    const wrapper = await mountSuspended(TransferNotice)
    await later(100)
    setHidden(true)
    await later(20 * 60_000)
    expect(api).toHaveBeenCalledTimes(1)
    setHidden(false)
    await later(100)
    expect(api).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('stops asking once it is unmounted', async () => {
    api.mockRejectedValue(refused(503))
    const wrapper = await mountSuspended(TransferNotice)
    await later(100)
    wrapper.unmount()
    setHidden(false)
    await later(10 * 60_000)
    expect(api).toHaveBeenCalledTimes(1)
  })

  const own = () => {
    useTransferTracker().job.value = boundaryCast<TransferJob>(JSON.parse('{"phase":"importing"}'), 'json')
  }

  it.each([401, 403])('drops a shown job after a %i and asks nothing more', async (status) => {
    api.mockResolvedValueOnce(exporting).mockRejectedValue(refused(status))
    const wrapper = await mountSuspended(TransferNotice)
    await later(10_000)
    expect(wrapper.text()).toBe('')
    await later(10 * 60_000)
    expect(api).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it.each([401, 403])('hides the own transfer after a %i and shows it again once a read answers', async (status) => {
    own()
    api.mockRejectedValue(refused(status))
    const wrapper = await mountSuspended(TransferNotice)
    await later(10 * 60_000)
    expect(wrapper.text()).toBe('')
    api.mockResolvedValue(exporting)
    useTransferTracker().track('job-2')
    await later(0)
    expect(wrapper.text()).toContain(en['transfer.notice.packing'])
    wrapper.unmount()
  })

  it('is not put into the page by itself while a selection bar is up', async () => {
    const bar = await mountSuspended(BulkBar, { props: { label: '1 selected', clearLabel: 'clear' } })
    api.mockResolvedValue(exporting)
    const wrapper = await mountSuspended(TransferNotice)
    await later(20_000)
    expect(wrapper.find('.transfer-notice').exists()).toBe(false)
    bar.unmount()
    await later(0)
    expect(wrapper.text()).toContain(en['transfer.notice.packing'])
    wrapper.unmount()
  })

  it('keeps its place, saying nothing, when the job ends while a selection bar is up', async () => {
    api.mockResolvedValueOnce(exporting).mockResolvedValue({ items: [], total: 0 })
    const wrapper = await mountSuspended(TransferNotice)
    await later(0)
    const bar = await mountSuspended(BulkBar, { props: { label: '1 selected', clearLabel: 'clear' } })
    await later(10_000)
    expect(wrapper.find('.transfer-notice').classes()).toContain('admin-notice--blank')
    bar.unmount()
    await later(0)
    expect(wrapper.find('.transfer-notice').exists()).toBe(false)
    wrapper.unmount()
  })

  it('can be closed by hand while a selection bar is up', async () => {
    api.mockResolvedValue(exporting)
    const wrapper = await mountSuspended(TransferNotice)
    await later(0)
    const bar = await mountSuspended(BulkBar, { props: { label: '1 selected', clearLabel: 'clear' } })
    await wrapper.find('.admin-notice__close').trigger('click')
    expect(wrapper.find('.transfer-notice').exists()).toBe(false)
    bar.unmount()
    wrapper.unmount()
  })

  it('stops claiming a job runs after three failed reads in a row, and shows it again once one answers', async () => {
    api.mockResolvedValueOnce(exporting).mockRejectedValue(refused(503))
    const wrapper = await mountSuspended(TransferNotice)
    await later(20_000)
    expect(wrapper.text()).toContain(en['transfer.notice.packing'])
    await later(10_000)
    expect(wrapper.text()).toBe('')
    api.mockResolvedValue(exporting)
    await later(5 * 60_000)
    expect(wrapper.text()).toContain(en['transfer.notice.packing'])
    wrapper.unmount()
  })

  it('asks at least every 30 seconds while the own transfer runs', async () => {
    own()
    const at: number[] = []
    api.mockImplementation(() => {
      at.push(Date.now())
      return Promise.reject(refused(503))
    })
    const wrapper = await mountSuspended(TransferNotice)
    await later(10 * 60_000)
    expect(Math.max(...at.slice(1).map((time, i) => time - (at[i] ?? 0)))).toBe(30_000)
    wrapper.unmount()
  })
})
