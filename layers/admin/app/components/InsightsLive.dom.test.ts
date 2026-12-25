import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { shallowRef } from 'vue'
import type { InsightsLoad, InsightsManifest, InsightsStats } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import { groupStats, serverLoad as loadOf } from '../utils/__fixtures__/server-load'
import InsightsLive from './InsightsLive.vue'

const manifest = boundaryCast<InsightsManifest>({ modules: [], pipelines: [] }, 'json')

const loadStats = vi.hoisted(() => vi.fn<() => Promise<unknown>>(() => Promise.resolve(null)))
const loadServerLoad = vi.hoisted(() => vi.fn<() => Promise<unknown>>(() => Promise.resolve(null)))
const stats = shallowRef<InsightsStats | null>(null)
const statsError = shallowRef<string | null>(null)
const serverLoad = shallowRef<InsightsLoad | null>(null)
const serverLoadError = shallowRef<string | null>(null)

vi.mock('#kestrel-admin/composables/useInsights', () => ({
  useInsights: () => ({ stats, statsError, loadStats, serverLoad, serverLoadError, loadServerLoad }),
}))

const served: InsightsStats = {
  generatedAt: 0,
  process: { startedAt: 0, uptimeMs: 61_000, pid: 7 },
  runs: { total: 3, active: 0, failed: 0, errors: 0 },
  pipelines: [{ name: 'login', count: 3, failed: 0, errors: 0, p50Ms: 2, p95Ms: 4, maxMs: 9, lastAt: 1757603300000 }],
  steps: [{ pipeline: 'login', step: 'authn.login', count: 3, failed: 0, errors: 0, p50Ms: 2, p95Ms: 4, maxMs: 9 }],
  groups: [groupStats()],
  events: [],
  recentFailures: [],
}

afterEach(() => {
  stats.value = null
  statsError.value = null
  serverLoad.value = null
  serverLoadError.value = null
})

describe('InsightsLive', () => {
  it('reads the figures on mount and again in the background every five seconds', async () => {
    vi.useFakeTimers()
    onTestFinished(() => { vi.useRealTimers() })
    const wrapper = await mountSuspended(InsightsLive, { props: { manifest }, shallow: true })
    expect(loadStats.mock.calls).toEqual([[{ background: false }]])
    await vi.advanceTimersByTimeAsync(4999)
    expect(loadStats).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(loadStats.mock.calls).toEqual([[{ background: false }], [{ background: true }]])
    wrapper.unmount()
  })

  it('heads every section like the panels of the other views, the figures with the time and the reload in the head', async () => {
    stats.value = served
    loadStats.mockImplementation(() => Promise.resolve(served))
    onTestFinished(() => { loadStats.mockImplementation(() => Promise.resolve(null)) })
    const wrapper = await mountSuspended(InsightsLive, { props: { manifest } })
    await flushPromises()

    expect(wrapper.findAll('h2').map((title) => title.text())).toEqual([
      en['insights.liveStatsLabel'], en['insights.failuresTitle'], en['insights.colPipelines'], en['insights.colSteps'], en['insights.groups.title'], en['insights.eventsTitle'],
    ])
    expect(wrapper.findAll('h2').every((title) => title.element.closest('.ui-panel__head') !== null)).toBe(true)
    const figures = wrapper.findAll('.ui-panel')[0]!
    expect(figures.get('.ui-panel__aside button').text()).toBe(en['insights.refresh'])
    expect(figures.get('.ui-panel__aside').text()).toContain(en['insights.lastUpdated'].replace('{time}', ''))
    expect(figures.findAll('.ui-stat')).toHaveLength(6)

    expect(wrapper.findAll('.ui-empty .ui-empty__title').map((title) => title.text())).toEqual([en['insights.noFailures'], en['insights.noEvents']])

    const [runs] = wrapper.findAll('table')
    const numeric = (cells: { attributes: (name: string) => string | undefined }[]) => cells.map((cell) => cell.attributes('data-numeric') !== undefined)
    expect(numeric(runs!.findAll('thead th'))).toEqual([false, true, true, true, true, true, true, false])
    expect(numeric(runs!.findAll('tbody td'))).toEqual([false, true, true, true, true, true, true, false])
    expect(runs!.get('tbody time').attributes('tabindex')).toBe('0')
    wrapper.unmount()
  })

  it('reads the server load on mount and in the background once a minute', async () => {
    vi.useFakeTimers()
    onTestFinished(() => { vi.useRealTimers() })
    loadServerLoad.mockClear()
    const wrapper = await mountSuspended(InsightsLive, { props: { manifest }, shallow: true })
    expect(loadServerLoad.mock.calls).toEqual([[{ background: false }]])
    await vi.advanceTimersByTimeAsync(59_999)
    expect(loadServerLoad).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(loadServerLoad.mock.calls).toEqual([[{ background: false }], [{ background: true }]])
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(loadServerLoad).toHaveBeenCalledTimes(2)
  })

  it('answers first whether a value is over its bound, then shows the load after the figures', async () => {
    stats.value = served
    serverLoad.value = loadOf()
    const wrapper = await mountSuspended(InsightsLive, { props: { manifest } })
    expect(wrapper.findAll('.ui-alert').map((alert) => alert.text())).toEqual([en['insights.perProcess'], en['insights.load.ok']])
    expect(wrapper.findAll('h2').slice(0, 3).map((title) => title.text())).toEqual([en['insights.liveStatsLabel'], en['insights.load.title'], en['insights.failuresTitle']])
    wrapper.unmount()
  })

  it('gives no verdict before the counters it also rests on are there', async () => {
    serverLoad.value = loadOf()
    const wrapper = await mountSuspended(InsightsLive, { props: { manifest } })
    expect(wrapper.text()).not.toContain(en['insights.load.ok'])
    stats.value = served
    await flushPromises()
    expect(wrapper.text()).toContain(en['insights.load.ok'])
    wrapper.unmount()
  })

  it('says that the load could not be read and leaves its panel out', async () => {
    stats.value = served
    serverLoadError.value = 'The server load could not be loaded.'
    const wrapper = await mountSuspended(InsightsLive, { props: { manifest } })
    expect(wrapper.get('.ui-alert--error').text()).toBe('The server load could not be loaded.')
    expect(wrapper.findAll('h2').map((title) => title.text())).not.toContain(en['insights.load.title'])
    wrapper.unmount()
  })

  it('keeps the reload in reach when the figures could not be read', async () => {
    statsError.value = 'The figures could not be loaded.'
    const wrapper = await mountSuspended(InsightsLive, { props: { manifest } })
    expect(wrapper.get('.ui-alert').text()).toContain(en['insights.perProcess'])
    expect(wrapper.findAll('.ui-panel')).toHaveLength(1)
    expect(wrapper.get('.ui-panel__aside button').text()).toBe(en['insights.refresh'])
    expect(wrapper.find('.ui-stat').exists()).toBe(false)
    wrapper.unmount()
  })
})
