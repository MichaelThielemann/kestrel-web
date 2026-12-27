import { flushPromises } from '@vue/test-utils'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { shallowRef } from 'vue'
import type { InsightsLoad, InsightsManifest, InsightsStats } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { boundaryCast } from '#kestrel/cast'
import { groupStats, loadSample, MINUTE, serverLoad as loadOf, START } from '../utils/__fixtures__/server-load'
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

function answers(startedAt = START) {
  const at = () => START + 5 * MINUTE + (Date.now() - START)
  loadStats.mockImplementation(() => {
    stats.value = { ...served, generatedAt: at(), process: { startedAt, uptimeMs: 61_000, pid: 7 } }
    statsError.value = null
    return Promise.resolve(stats.value)
  })
  loadServerLoad.mockImplementation(() => {
    const minute = Math.floor((at() - START) / MINUTE)
    serverLoad.value = loadOf({ recent: [loadSample(minute - 1), loadSample(minute)] })
    serverLoadError.value = null
    return Promise.resolve(serverLoad.value)
  })
}
function failStats() {
  loadStats.mockImplementation(() => {
    statsError.value = 'The figures could not be loaded.'
    return Promise.resolve(null)
  })
}
function failLoad() {
  loadServerLoad.mockImplementation(() => {
    serverLoadError.value = 'The server load could not be loaded.'
    return Promise.resolve(null)
  })
}
function hide(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

afterEach(() => {
  stats.value = null
  statsError.value = null
  serverLoad.value = null
  serverLoadError.value = null
  loadStats.mockReset().mockImplementation(() => Promise.resolve(null))
  loadServerLoad.mockReset().mockImplementation(() => Promise.resolve(null))
  Reflect.deleteProperty(document, 'hidden')
  vi.useRealTimers()
})

describe('InsightsLive', () => {
  it('reads the figures on mount and again in the background every five seconds', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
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
    onTestFinished(() => {
      loadStats.mockImplementation(() => Promise.resolve(null))
    })
    const wrapper = await mountSuspended(InsightsLive, { props: { manifest } })
    await flushPromises()

    expect(wrapper.findAll('h2').map((title) => title.text())).toEqual([
      en['insights.liveStatsLabel'],
      en['insights.failuresTitle'],
      en['insights.colPipelines'],
      en['insights.colSteps'],
      en['insights.groups.title'],
      en['insights.eventsTitle'],
    ])
    expect(wrapper.findAll('h2').every((title) => title.element.closest('.ui-panel__head') !== null)).toBe(true)
    const figures = wrapper.findAll('.ui-panel')[0]!
    expect(figures.get('.ui-panel__aside button').text()).toBe(en['insights.refresh'])
    expect(figures.get('.ui-panel__aside').text()).toContain(en['insights.lastUpdated'].replace('{time}', ''))
    expect(figures.findAll('.ui-stat')).toHaveLength(6)

    expect(wrapper.findAll('.ui-empty .ui-empty__title').map((title) => title.text())).toEqual([
      en['insights.noFailures'],
      en['insights.noEvents'],
    ])

    const [runs] = wrapper.findAll('table')
    const numeric = (cells: { attributes: (name: string) => string | undefined }[]) =>
      cells.map((cell) => cell.attributes('data-numeric') !== undefined)
    expect(numeric(runs!.findAll('thead th'))).toEqual([false, true, true, true, true, true, true, false])
    expect(numeric(runs!.findAll('tbody td'))).toEqual([false, true, true, true, true, true, true, false])
    expect(runs!.get('tbody time').attributes('tabindex')).toBe('0')
    wrapper.unmount()
  })

  it('reads the server load on mount and in the background once a minute', async () => {
    vi.useFakeTimers()
    onTestFinished(() => {
      vi.useRealTimers()
    })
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

  describe('with a server that answers', () => {
    const mountLive = async () => {
      vi.useFakeTimers({ now: START, toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
      const live = await mountSuspended(InsightsLive, { props: { manifest } })
      onTestFinished(() => {
        live.unmount()
      })
      await vi.advanceTimersByTimeAsync(0)
      return live
    }
    type Live = Awaited<ReturnType<typeof mountLive>>
    const green = (live: Live) => live.find('.insights-live > .ui-alert--success').exists()
    const memory = (live: Live) =>
      live
        .findAll('.ui-stat')
        .find((stat) => stat.text().startsWith('Memory'))
        ?.get('.ui-stat__value')
        .text()

    it('answers first whether a value is over its warning level, then shows the load after the figures', async () => {
      answers()
      const live = await mountLive()
      expect(live.findAll('.ui-alert').map((alert) => alert.text())).toEqual([
        en['insights.perProcess'],
        en['insights.load.ok'],
      ])
      expect(
        live
          .findAll('h2')
          .slice(0, 3)
          .map((title) => title.text()),
      ).toEqual([en['insights.liveStatsLabel'], en['insights.load.title'], en['insights.failuresTitle']])
    })

    it('takes the all-clear back at the first read that fails and shows no old value as the present one', async () => {
      answers()
      const live = await mountLive()
      expect([green(live), memory(live)]).toEqual([true, '200 MB'])
      failStats()
      failLoad()
      await vi.advanceTimersByTimeAsync(5000)
      expect([green(live), memory(live)]).toEqual([false, '200 MB'])
      await vi.advanceTimersByTimeAsync(4 * MINUTE)
      expect([green(live), memory(live)]).toEqual([false, '—no value'])
      expect(live.text()).toContain('last measured 4 minutes ago')
      expect(live.get('.insights-live__updated').text()).toBe('Last updated 4 minutes ago')
    })

    it('goes on with the time while a read does not end, and counts no seconds between two that do', async () => {
      answers()
      const live = await mountLive()
      const updated = () => live.get('.insights-live__updated').text()
      loadStats.mockImplementation(
        () =>
          new Promise((resolve) => {
            setTimeout(() => {
              resolve(stats.value)
            }, 400)
          }),
      )
      await vi.advanceTimersByTimeAsync(5200)
      expect(updated()).toBe('Last updated now')
      loadStats.mockImplementation(() => new Promise(() => {}))
      loadServerLoad.mockImplementation(() => new Promise(() => {}))
      await vi.advanceTimersByTimeAsync(4 * MINUTE)
      expect([updated(), green(live), memory(live)]).toEqual(['Last updated 4 minutes ago', false, '—no value'])
    })

    it('gives no all-clear while only the load cannot be read', async () => {
      answers()
      const live = await mountLive()
      failLoad()
      await vi.advanceTimersByTimeAsync(MINUTE)
      expect(green(live)).toBe(false)
    })

    it('gives none on old counters while only their read does not end', async () => {
      answers()
      const live = await mountLive()
      loadStats.mockImplementation(() => new Promise(() => {}))
      await vi.advanceTimersByTimeAsync(2 * MINUTE)
      expect(green(live)).toBe(true)
      const neutral = () =>
        live
          .findAll('.insights-live > .ui-alert--info')
          .map((alert) => alert.text())
          .slice(1)
      expect(neutral()).toEqual([])
      await vi.advanceTimersByTimeAsync(1.5 * MINUTE)
      expect([green(live), memory(live)]).toEqual([false, '200 MB'])
      expect(neutral()).toEqual([expect.stringMatching(/^No current counters, they were last read 3 minutes ago\./)])
    })

    it('leaves the reason to the error where the counters cannot be read', async () => {
      answers()
      const live = await mountLive()
      failStats()
      await vi.advanceTimersByTimeAsync(4 * MINUTE)
      expect(
        live
          .findAll('.insights-live > .ui-alert')
          .map((alert) => alert.classes().find((name) => /--(info|error|success)$/.test(name))),
      ).toEqual(['ui-alert--info', 'ui-alert--error'])
    })

    it('gives none without the counters, and its figures get old all the same', async () => {
      answers()
      failStats()
      const live = await mountLive()
      expect([green(live), memory(live)]).toEqual([false, '200 MB'])
      failLoad()
      await vi.advanceTimersByTimeAsync(4 * MINUTE)
      expect(memory(live)).toBe('—no value')
    })

    it('reads the load again at once after a restart and does not show that of the process before', async () => {
      answers()
      const live = await mountLive()
      expect(loadServerLoad).toHaveBeenCalledTimes(1)
      answers(START + 4 * MINUTE)
      let answer: (load: InsightsLoad) => void = () => {}
      loadServerLoad.mockImplementation(
        () =>
          new Promise((resolve) => {
            answer = resolve
          }),
      )
      await vi.advanceTimersByTimeAsync(5000)
      expect(loadServerLoad).toHaveBeenCalledTimes(2)
      expect(loadServerLoad).toHaveBeenLastCalledWith({ background: true })
      expect([green(live), memory(live)]).toEqual([false, ''])
      serverLoad.value = loadOf({ recent: [] })
      answer(serverLoad.value)
      await vi.advanceTimersByTimeAsync(0)
      expect(live.text()).toContain(en['insights.load.empty'])
    })

    it('takes a counter of an older process beside it for no restart', async () => {
      answers()
      await mountLive()
      answers(START - 9 * MINUTE)
      await vi.advanceTimersByTimeAsync(5000)
      expect(loadServerLoad).toHaveBeenCalledTimes(1)
    })

    it('does not read the load in a hidden tab, and reads it once the tab is seen again', async () => {
      answers()
      await mountLive()
      hide(true)
      await vi.advanceTimersByTimeAsync(5 * MINUTE)
      expect(loadServerLoad).toHaveBeenCalledTimes(1)
      hide(false)
      await vi.advanceTimersByTimeAsync(0)
      expect(loadServerLoad).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(MINUTE)
      expect(loadServerLoad).toHaveBeenCalledTimes(3)
    })

    it('leads from a finding to its row, marks it, puts the focus on it, and leads back from there', async () => {
      answers()
      loadServerLoad.mockImplementation(() => {
        serverLoad.value = loadOf({ recent: [3, 4, 5].map((minute) => loadSample(minute, { loopShare: 0.95 })) })
        return Promise.resolve(serverLoad.value)
      })
      vi.useFakeTimers({ now: START, toFake: ['Date', 'setInterval', 'clearInterval'] })
      const live = await mountSuspended(InsightsLive, { props: { manifest }, attachTo: document.body })
      onTestFinished(() => {
        live.unmount()
      })
      await flushPromises()
      const link = live.get<HTMLElement>('.insights-live > .ui-alert--warning .ui-place-link')
      link.element.focus()
      await link.trigger('click')
      await flushPromises()
      const marked = live.findAll('.ui-table__row--marked')
      expect(marked).toHaveLength(1)
      expect(marked[0]?.get('td .insights-name').text()).toBe('login')
      expect(marked[0]?.attributes('aria-current')).toBe('true')
      expect(document.activeElement).toBe(marked[0]?.element)
      expect(live.findAll('tbody .ui-place-link')).toHaveLength(1)
      await marked[0]?.get('.ui-place-link').trigger('click')
      await flushPromises()
      expect(document.activeElement).toBe(link.element)
      expect(live.find('.ui-table__row--marked').exists()).toBe(false)
    })

    it('leads back to the top when the finding is gone meanwhile', async () => {
      answers()
      const busy = loadOf({ recent: [3, 4, 5].map((minute) => loadSample(minute, { loopShare: 0.95 })) })
      loadServerLoad.mockImplementation(() => {
        serverLoad.value = busy
        return Promise.resolve(busy)
      })
      vi.useFakeTimers({ now: START, toFake: ['Date', 'setInterval', 'clearInterval'] })
      const live = await mountSuspended(InsightsLive, { props: { manifest }, attachTo: document.body })
      onTestFinished(() => {
        live.unmount()
      })
      await flushPromises()
      const link = live.get<HTMLElement>('.insights-live > .ui-alert--warning .ui-place-link')
      link.element.focus()
      await link.trigger('click')
      await flushPromises()
      serverLoad.value = loadOf()
      await flushPromises()
      await live.get('.ui-table__row--marked .ui-place-link').trigger('click')
      await flushPromises()
      expect(document.activeElement).toBe(live.get('.insights-live').element)
    })

    it('holds the place of the load while it is read for the first time', async () => {
      loadServerLoad.mockImplementation(() => new Promise(() => {}))
      const live = await mountLive()
      expect(live.findAll('h2').map((title) => title.text())).toContain(en['insights.load.title'])
      expect(live.findAll('.ui-stat-strip__list[aria-busy="true"]')).toHaveLength(2)
    })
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
