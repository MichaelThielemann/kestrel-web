import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import type { InsightsLoad as Load } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import { groupStats, loadSample, MB, MINUTE, serverLoad, START } from '../utils/__fixtures__/server-load'
import InsightsGroups from './InsightsGroups.vue'
import InsightsLoad from './InsightsLoad.vue'
import InsightsLoadFindings from './InsightsLoadFindings.vue'

let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

async function panel(load: Load, patch: { now?: number | null; uptimeMs?: number | null } = {}): Promise<VueWrapper> {
  wrapper = await mountSuspended(InsightsLoad, { props: { load, now: null, uptimeMs: null, ...patch } })
  return wrapper
}

const figures = (view: VueWrapper) => Object.fromEntries(view.findAll('.ui-stat').map((stat) => [stat.get('.ui-stat__label').text(), [stat.get('.ui-stat__value').text(), stat.find('.ui-stat__hint').exists() ? stat.get('.ui-stat__hint').text() : '']]))
const choose = (view: VueWrapper, label: string) => view.findAll('.ui-btngroup__item').find((item) => item.text() === label)?.trigger('click')

describe('the server load', () => {
  it('shows each value with what it is measured against, and explains each one behind its button', async () => {
    const view = await panel(serverLoad())
    expect(figures(view)).toEqual({
      'Memory': ['200 MB', '39% of 512 MB'],
      'Peak memory': ['210 MB', 'since the start'],
      'CPU': ['10%', 'of one core'],
      'Event loop': ['10%', 'longest pause 30 ms'],
      'Database': ['8%', '5% in atomic groups'],
      'Longest wait': ['48 ms', '0.2% over 10 ms'],
    })
    expect(view.findAll('.ui-stat .ui-field-help')).toHaveLength(6)
  })

  it('says when no limit is set and draws no bound for the memory then', async () => {
    const view = await panel(serverLoad({ limitBytes: null }))
    expect(figures(view)['Memory']).toEqual(['200 MB', en['insights.load.memoryNoLimit']])
    expect(view.findAll('.ui-trend').map((curve) => curve.find('.ui-trend__bound').exists())).toEqual([false, false, true, true])
  })

  it('names what each curve shows for whoever does not see it', async () => {
    const view = await panel(serverLoad({ recent: [loadSample(1), loadSample(6, { rssBytes: 300 * MB })] }))
    const names = view.findAll('.ui-trend__plot').map((plot) => plot.attributes('aria-label') ?? '')
    expect(names.map((name) => name.split(':')[0])).toEqual(['Memory', 'CPU', 'Event loop', 'Database in atomic groups'])
    expect(names[0]).toMatch(/last 300 MB, at most 300 MB, bound 435 MB, 4 min without a measurement$/)
  })

  it('shows a gap as a gap, in the curves with its key and in the table as a row without values', async () => {
    const view = await panel(serverLoad({ recent: [loadSample(1), loadSample(6)] }))
    expect(view.findAll('.ui-trend__gap')).toHaveLength(4)
    expect(view.get('.ui-trend-key:last-child').text()).toBe(en['insights.load.gapKeyHour'].replace('{time}', '4 min'))
    await choose(view, en['insights.load.viewTable'])
    expect(view.findAll('tbody tr').map((row) => row.findAll('td').length)).toEqual([9, 1, 9])
    expect(view.findAll('tbody tr')[1]?.text()).toBe(en['insights.load.gapRow'].replace('{time}', '4 min'))
  })

  it('does not say where a gap lies inside a merged stretch', async () => {
    const view = await panel(serverLoad({ sinceStart: [loadSample(8, { ms: 8 * MINUTE }), loadSample(16, { ms: 5 * MINUTE })] }))
    expect(view.find('.ui-trend__gap').exists()).toBe(false)
    await choose(view, en['insights.load.rangeStart'])
    expect(view.get('.ui-trend-key:last-child').text()).toBe(en['insights.load.gapKeyStart'].replace('{time}', '3 min'))
  })

  it('shows no old value as the present one', async () => {
    const view = await panel(serverLoad(), { now: START + 25 * MINUTE })
    expect(figures(view)['Memory']).toEqual(['—', 'last measured 20 minutes ago'])
    expect(figures(view)['CPU']?.[0]).toBe('—')
    expect(view.findAll('.ui-trend__gap')).toHaveLength(4)
  })

  it('says that calls gave up waiting', async () => {
    const view = await panel(serverLoad({ waits: { count: 100, over10Ms: 1, timedOut: 3, totalMs: 10, maxMs: 5000 } }))
    expect(view.get('.ui-stat__error').text()).toBe('3 given up')
  })

  it('offers no choice before the first sample and says when it comes, or that none came', async () => {
    const early = await panel(serverLoad({ recent: [], peakRssBytes: 0 }), { uptimeMs: 20_000 })
    expect(early.get('.ui-empty').text()).toBe(en['insights.load.empty'] + en['insights.load.emptyHint'])
    expect(early.find('.ui-btngroup').exists()).toBe(false)
    early.unmount()
    const late = await panel(serverLoad({ recent: [], peakRssBytes: 0 }), { uptimeMs: 12 * MINUTE })
    expect(late.get('.ui-empty').text()).toContain('12 min')
  })
})

describe('the findings', () => {
  const findings = async (load: Load, groups = [groupStats()], now: number | null = null) => {
    wrapper = await mountSuspended(InsightsLoadFindings, { props: { load, groups, now } })
    return wrapper
  }

  it('says that nothing is over its bound, and nothing at all without a sample of now', async () => {
    expect((await findings(serverLoad())).text()).toBe(en['insights.load.ok'])
    wrapper?.unmount()
    expect((await findings(serverLoad({ recent: [] }))).find('.ui-alert').exists()).toBe(false)
    wrapper?.unmount()
    expect((await findings(serverLoad(), undefined, START + 25 * MINUTE)).find('.ui-alert').exists()).toBe(false)
  })

  it('leads with what is wrong, then the cause and what to do', async () => {
    const view = await findings(serverLoad({ peakRssBytes: 470 * MB, recent: [loadSample(1, { rssBytes: 460 * MB })] }))
    expect(view.get('.ui-alert--warning .ui-alert__title').text()).toBe('1 value is over its bound')
    const [one] = view.findAll('li')
    expect(one?.get('strong').text()).toBe(en['insights.load.finding.memoryTitle'])
    expect(one?.get('.ui-message-lines__message').text()).toContain('460 MB of 512 MB are in use (90%)')
    expect(one?.get('.fix-line').text()).toBe(`${en['fix.label']}: ${en['insights.load.finding.memoryFix']}`)
  })

  it('names the group, how often it was cut off and how many more there are', async () => {
    const cut = groupStats({ pipeline: 'importRows', group: 2, failed: { begin: 0, commit: 0, rollback: 0, timeout: 3 } })
    const view = await findings(serverLoad(), [cut, groupStats({ holdMaxMs: 1500 })])
    expect(view.get('li').text()).toContain('Cut off since the start, 3×: importRows, group 2.')
    expect(view.get('.ui-message-lines__line').text()).toBe('1 more group is over the bound, see "Atomic groups".')
  })
})

describe('the atomic groups', () => {
  it('puts the group that held longest first and marks what is over its bound', async () => {
    wrapper = await mountSuspended(InsightsGroups, { props: { groups: [groupStats(), groupStats({ pipeline: 'importRows', holdMaxMs: 1500, failed: { begin: 1, commit: 1, rollback: 0, timeout: 2 } })] } })
    const [first, second] = wrapper.findAll('tbody tr')
    expect(first?.findAll('td').map((cell) => cell.text())).toEqual(['importRows', '1', '12', '0', '2', '2', '8 ms', '21 ms', '1.5 sec', '4 ms'])
    expect(first?.findAll('.ui-badge').map((badge) => badge.text())).toEqual(['2', '1.5 sec'])
    expect(second?.find('.ui-badge').exists()).toBe(false)
  })

  it('says when no group ran yet', async () => {
    wrapper = await mountSuspended(InsightsGroups, { props: { groups: [] } })
    expect(wrapper.get('.ui-empty').text()).toBe(en['insights.groups.empty'])
  })
})
