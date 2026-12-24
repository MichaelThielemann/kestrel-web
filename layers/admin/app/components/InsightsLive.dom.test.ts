import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { shallowRef } from 'vue'
import type { InsightsManifest, InsightsStats } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import InsightsLive from './InsightsLive.vue'

const manifest = boundaryCast<InsightsManifest>({ modules: [], pipelines: [] }, 'json')

const loadStats = vi.hoisted(() => vi.fn<() => Promise<unknown>>(() => Promise.resolve(null)))
const stats = shallowRef<InsightsStats | null>(null)
const statsError = shallowRef<string | null>(null)

vi.mock('#kestrel-admin/composables/useInsights', () => ({
  useInsights: () => ({ stats, statsError, loadStats }),
}))

const served: InsightsStats = {
  generatedAt: 0,
  process: { startedAt: 0, uptimeMs: 61_000, pid: 7 },
  runs: { total: 3, active: 0, failed: 0, errors: 0 },
  pipelines: [{ name: 'login', count: 3, failed: 0, errors: 0, p50Ms: 2, p95Ms: 4, lastAt: 1757603300000 }],
  steps: [{ pipeline: 'login', step: 'authn.login', count: 3, failed: 0, errors: 0, p50Ms: 2, p95Ms: 4 }],
  events: [],
  ratelimit: [],
  recentFailures: [],
}

afterEach(() => {
  stats.value = null
  statsError.value = null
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
      en['insights.liveStatsLabel'], en['insights.failuresTitle'], en['insights.colPipelines'], en['insights.colSteps'], en['insights.eventsTitle'], en['insights.rateLimitTitle'],
    ])
    expect(wrapper.findAll('h2').every((title) => title.element.closest('.ui-panel__head') !== null)).toBe(true)
    const figures = wrapper.findAll('.ui-panel')[0]!
    expect(figures.get('.ui-panel__aside button').text()).toBe(en['insights.refresh'])
    expect(figures.get('.ui-panel__aside').text()).toContain(en['insights.lastUpdated'].replace('{time}', ''))
    expect(figures.findAll('.ui-stat')).toHaveLength(6)

    expect(wrapper.findAll('.ui-empty .ui-empty__title').map((title) => title.text())).toEqual([en['insights.noFailures'], en['insights.noEvents'], en['insights.noRateLimitBuckets']])

    const [runs] = wrapper.findAll('table')
    const numeric = (cells: { attributes: (name: string) => string | undefined }[]) => cells.map((cell) => cell.attributes('data-numeric') !== undefined)
    expect(numeric(runs!.findAll('thead th'))).toEqual([false, true, true, true, true, true, false])
    expect(numeric(runs!.findAll('tbody td'))).toEqual([false, true, true, true, true, true, false])
    expect(runs!.get('tbody time').attributes('tabindex')).toBe('0')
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
