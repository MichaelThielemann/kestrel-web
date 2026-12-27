import { mountSuspended } from '@nuxt/test-utils/runtime'
import type { VueWrapper } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import type { InsightsLoad as Load } from '#kestrel-admin/types/api'
import { en } from '#kestrel-admin/i18n/en'
import {
  groupStats,
  liveCounters,
  loadSample,
  manifestPipeline,
  MB,
  MINUTE,
  serverLoad,
  START,
} from '../utils/__fixtures__/server-load'
import InsightsGroups from './InsightsGroups.vue'
import InsightsLoad from './InsightsLoad.vue'
import InsightsLoadFindings from './InsightsLoadFindings.vue'

let wrapper: VueWrapper | null = null

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

async function panel(
  load: Load | null,
  patch: { now?: number | null; uptimeMs?: number | null; startedAt?: number | null } = {},
): Promise<VueWrapper> {
  wrapper = await mountSuspended(InsightsLoad, {
    props: { load, now: null, uptimeMs: null, startedAt: null, ...patch },
  })
  return wrapper
}

const figures = (view: VueWrapper) =>
  Object.fromEntries(
    view
      .findAll('.ui-stat')
      .map((stat) => [
        stat.get('.ui-stat__label').text(),
        [
          stat.get('.ui-stat__value').text(),
          stat.find('.ui-stat__hint').exists() ? stat.get('.ui-stat__hint').text() : '',
        ],
      ]),
  )
const choose = (view: VueWrapper, label: string) =>
  view
    .findAll('.ui-btngroup__item')
    .find((item) => item.text() === label)
    ?.trigger('click')

describe('the server load', () => {
  it('shows each value with what it is measured against, and explains each one behind its button', async () => {
    const view = await panel(serverLoad())
    expect(figures(view)).toEqual({
      Memory: ['200 MB', '39% of 512 MB'],
      'Peak memory': ['210 MB', 'since the start'],
      CPU: ['10%', 'of one core'],
      'Event loop': ['10%', 'longest pause 30 ms'],
      Database: ['8%', '5% in atomic groups'],
      'Longest wait': ['48 ms', '0.2% over 10 ms'],
    })
    expect(view.findAll('.ui-stat .ui-field-help')).toHaveLength(6)
  })

  it('holds the place of the figures while they are read for the first time', async () => {
    const view = await panel(null)
    expect(view.get('.ui-stat-strip__list').attributes('aria-busy')).toBe('true')
    expect(view.findAll('.ui-stat__label').map((label) => label.text())).toEqual([
      'Memory',
      'Peak memory',
      'CPU',
      'Event loop',
      'Database',
      'Longest wait',
    ])
    expect(view.find('.ui-empty').exists()).toBe(false)
    expect(view.find('.ui-btngroup').exists()).toBe(false)
  })

  it('tells the warning level of the memory from its limit', async () => {
    const view = await panel(serverLoad())
    expect(view.findAll('.ui-trend').map((curve) => curve.find('.ui-trend__limit').exists())).toEqual([
      true,
      false,
      false,
      false,
    ])
    expect(view.findAll('.ui-trend-key').map((key) => key.text())).toEqual(['Warning level', 'Memory limit'])
    expect(view.get('.ui-trend__plot').attributes('aria-label')).toMatch(
      /peak 200 MB, warning level 435 MB, memory limit 512 MB$/,
    )
    expect(
      view
        .findAll('.ui-trend__scale')[0]
        ?.findAll('.ui-trend__tick')
        .map((tick) => tick.text()),
    ).toEqual(['512 MB', '435 MB', '0'])
  })

  it('counts the minutes over the warning level for every curve that has one', async () => {
    const recent = [1, 2, 3].map((minute) =>
      loadSample(minute, { rssBytes: 440 * MB, cpuShare: 1.4, loopShare: 0.95, groupShare: 0.6 }),
    )
    const view = await panel(serverLoad({ recent }))
    expect(view.findAll('.insights-load-curves__readout').map((line) => line.text())).toEqual([
      'Peak 440 MB, 3 min over the warning level',
      'Peak 140%',
      'Peak 95%, 3 min over the warning level',
      'Peak 60%, 3 min over the warning level',
    ])
  })

  it('calls a share an average once entries are merged, and says what an entry stands for', async () => {
    const view = await panel(
      serverLoad({
        groupShareOver50: 6,
        sinceStart: [loadSample(8, { ms: 8 * MINUTE, cpuShare: 0.16 }), loadSample(16, { ms: 8 * MINUTE })],
      }),
    )
    expect(view.find('.insights-load__merged').exists()).toBe(false)
    await choose(view, en['insights.load.rangeStart'])
    expect(view.findAll('.insights-load-curves__readout').map((line) => line.text())).toEqual([
      'Peak 200 MB',
      'Highest average 16%',
      'Highest average 10%',
      'Highest average 5%, 6 min over the warning level',
    ])
    expect(view.findAll('.ui-trend__plot')[1]?.attributes('aria-label')).toContain('last 10%, highest average 16%')
    expect(view.get('.insights-load__merged').text()).toBe(en['insights.load.merged'].replace('{time}', '8 min'))
    await choose(view, en['insights.load.viewTable'])
    expect(view.find('.insights-load__merged').exists()).toBe(true)
  })

  it('says when no limit is set and draws no bound for the memory then', async () => {
    const view = await panel(serverLoad({ limitBytes: null }))
    expect(figures(view)['Memory']).toEqual(['200 MB', en['insights.load.memoryNoLimit']])
    expect(view.findAll('.ui-trend').map((curve) => curve.find('.ui-trend__bound').exists())).toEqual([
      false,
      false,
      true,
      true,
    ])
  })

  it('names what each curve shows for whoever does not see it', async () => {
    const view = await panel(serverLoad({ recent: [loadSample(1), loadSample(6, { rssBytes: 300 * MB })] }))
    const names = view.findAll('.ui-trend__plot').map((plot) => plot.attributes('aria-label') ?? '')
    expect(names.map((name) => name.split(':')[0])).toEqual([
      'Memory',
      'CPU',
      'Event loop',
      'Database in atomic groups',
    ])
    expect(names[0]).toMatch(
      /last 300 MB, peak 300 MB, warning level 435 MB, memory limit 512 MB, 4 min without a measurement$/,
    )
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
    const view = await panel(
      serverLoad({ sinceStart: [loadSample(8, { ms: 8 * MINUTE }), loadSample(16, { ms: 5 * MINUTE })] }),
    )
    expect(view.find('.ui-trend__gap').exists()).toBe(false)
    await choose(view, en['insights.load.rangeStart'])
    expect(view.get('.ui-trend-key:last-child').text()).toBe(en['insights.load.gapKeyStart'].replace('{time}', '3 min'))
  })

  it('shows no old value as the present one', async () => {
    const view = await panel(serverLoad(), { now: START + 25 * MINUTE })
    expect(figures(view)['Memory']).toEqual(['—no value', 'last measured 20 minutes ago'])
    expect(figures(view)['CPU']?.[0]).toBe('—no value')
    expect(view.findAll('.ui-trend__gap')).toHaveLength(4)
  })

  it('says that calls gave up waiting', async () => {
    const view = await panel(serverLoad({ waits: { count: 100, over10Ms: 1, timedOut: 3, totalMs: 10, maxMs: 5000 } }))
    expect(view.get('.ui-stat__warning').text()).toBe('3 given up since the start')
    expect(view.find('.ui-stat__error').exists()).toBe(false)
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
  const findings = async (
    load: Load,
    patch: {
      counters?: ReturnType<typeof liveCounters>
      now?: number | null
      complete?: boolean
      loadFailed?: boolean
      oldCountersAt?: number | null
    } = {},
  ) => {
    wrapper = await mountSuspended(InsightsLoadFindings, {
      props: {
        load,
        counters: liveCounters(),
        now: null,
        complete: true,
        loadFailed: false,
        oldCountersAt: null,
        pipelines,
        ...patch,
      },
    })
    return wrapper
  }
  const pipelines = [
    manifestPipeline('updatePage', [
      ['content.create:pages', 1],
      ['content.update:pages', 2],
    ]),
  ]
  const cutOff = (timeout: number) => ({ begin: 0, commit: 0, rollback: 0, timeout })

  it('gives the all-clear only on a sample of now and with everything read', async () => {
    expect((await findings(serverLoad())).get('.ui-alert').text()).toBe(en['insights.load.ok'])
    wrapper?.unmount()
    expect((await findings(serverLoad({ recent: [] }))).find('.ui-alert').exists()).toBe(false)
    wrapper?.unmount()
    expect((await findings(serverLoad(), { now: START + 25 * MINUTE })).find('.ui-alert--success').exists()).toBe(false)
    wrapper?.unmount()
    expect((await findings(serverLoad(), { complete: false })).find('.ui-alert').exists()).toBe(false)
  })

  it('leads with what is wrong, then the cause and what to do', async () => {
    const view = await findings(
      serverLoad({ peakRssBytes: 470 * MB, recent: [loadSample(1, { rssBytes: 460 * MB })] }),
      { complete: false },
    )
    expect(view.get('.ui-alert--warning .ui-alert__title').text()).toBe(
      '1 value was over its warning level in the last 60 minutes',
    )
    const [one] = view.findAll('li')
    expect(one?.get('strong').text()).toBe(en['insights.load.finding.memoryTitle'])
    expect(one?.get('.ui-message-lines__message').text()).toContain('460 MB of 512 MB are in use (90%)')
    expect(one?.get('.fix-line').text()).toBe(`${en['fix.label']}: ${en['insights.load.finding.memoryFix']}`)
  })

  it('leads with what an aborted group left behind, says when, and leads to the group and to a step long enough to be the cause', async () => {
    const cut = groupStats({ pipeline: 'updatePage', group: 2, holdMaxMs: 690, failed: cutOff(3) })
    const recent = [loadSample(1, { abortedGroups: 1 }), loadSample(2)]
    const view = await findings(serverLoad({ recent }), {
      counters: liveCounters({
        groups: [cut, groupStats({ holdMaxMs: 1500 }), groupStats({ pipeline: 'login', failed: cutOff(1) })],
      }),
    })
    expect(view.get('.ui-alert__title').text()).toBe(en['insights.load.failed'])
    expect(view.get('strong').text()).toBe('Changes were not saved')
    expect(view.get('.ui-message-lines__message').text()).toMatch(
      /^In the last 60 minutes 1 atomic group did not get its turn or ran into the time limit, last at \d+:\d\d.*\. Most often since the start: updatePage, group 2\. Since the start the step content\.update:pages ran longest in this group \(700 ms\): this may be the cause\.$/,
    )
    expect(view.get('.ui-message-lines__line').text()).toBe(
      '1 more group was aborted since the start, see "Atomic groups".',
    )
    expect(view.findAll('.ui-place-link').map((link) => link.text())).toEqual([
      'updatePage, group 2',
      'content.update:pages',
    ])
    for (const link of view.findAll('.ui-place-link')) await link.trigger('click')
    expect(view.emitted('show')).toEqual([['group:updatePage:2'], ['step:updatePage:content.update:pages']])
  })

  it('leaves an abort of an earlier hour to the figure and the table', async () => {
    const view = await findings(
      serverLoad({ waits: { count: 100, over10Ms: 1, timedOut: 7, totalMs: 10, maxMs: 5000 } }),
      { counters: liveCounters({ groups: [groupStats({ failed: cutOff(3) })] }) },
    )
    expect(view.get('.ui-alert').text()).toBe(en['insights.load.ok'])
  })

  it('says nothing above the figures about a group that only ran for over a second', async () => {
    expect(
      (await findings(serverLoad(), { counters: liveCounters({ groups: [groupStats({ holdMaxMs: 1500 })] }) }))
        .get('.ui-alert')
        .text(),
    ).toBe(en['insights.load.ok'])
  })

  it('names the slowest pipeline of a busy server and leads to its row', async () => {
    const view = await findings(
      serverLoad({ recent: [1, 2, 3].map((minute) => loadSample(minute, { loopShare: 0.95 })) }),
    )
    expect(view.get('.ui-message-lines__message').text()).toMatch(
      / Since the start the pipeline listPages ran longest \(1\.9 sec\): this may be the cause\.$/,
    )
    await view.get('.ui-place-link').trigger('click')
    expect(view.emitted('show')).toEqual([['pipeline:listPages']])
  })

  it('says that calls to the database failed because they waited too long, and does not call them a value', async () => {
    const recent = [loadSample(1, { timedOutCalls: 4 }), loadSample(2, { timedOutCalls: 3 })]
    const view = await findings(serverLoad({ recent }))
    expect(view.get('.ui-alert__title').text()).toBe(en['insights.load.failed'])
    expect(view.get('strong').text()).toBe(en['insights.load.finding.timedOutCallsTitle'])
    expect(view.get('.ui-message-lines__message').text()).toMatch(
      /^In the last 60 minutes 7 calls waited too long for the database and gave up, last at \d+:\d\d/,
    )
  })

  it('counts only measured values in the heading when something failed as well', async () => {
    const recent = [1, 2, 3].map((minute) => loadSample(minute, { loopShare: 0.95, timedOutCalls: 1 }))
    expect((await findings(serverLoad({ recent }))).get('.ui-alert__title').text()).toBe(
      '1 value was over its warning level in the last 60 minutes, and something failed',
    )
  })

  it('names no step after a pause that none of them was long enough for', async () => {
    const view = await findings(
      serverLoad({ recent: [1, 2, 3].map((minute) => loadSample(minute, { loopDelayMaxMs: 2600 })) }),
    )
    expect(view.get('.ui-message-lines__message').text()).toMatch(/2\.6 sec\.$/)
    expect(view.find('.ui-place-link').exists()).toBe(false)
  })

  it('says when measuring stopped, in place of the all-clear and above older findings, and announces it once', async () => {
    const view = await findings(serverLoad(), { now: START + 6 * MINUTE })
    const spoken = () => view.get('[role="status"]').text()
    expect(spoken()).toBe(en['insights.load.ok'])
    await view.setProps({ now: START + 12 * MINUTE })
    expect(view.findAll('.ui-alert').map((alert) => alert.text())).toEqual([
      'No current measurement, the last one was 7 minutes ago. When the server could not measure, the cause is in its log.',
    ])
    expect(view.get('.ui-alert').classes()).toContain('ui-alert--info')
    expect(spoken()).toBe(en['insights.load.staleSpoken'])
    await view.setProps({ now: START + 14 * MINUTE })
    expect(view.get('.ui-alert').text()).toContain('9 minutes ago')
    expect(spoken()).toBe(en['insights.load.staleSpoken'])
    await view.setProps({ load: serverLoad({ recent: [loadSample(5, { timedOutCalls: 1 })] }) })
    expect(
      view.findAll('.ui-alert').map((alert) => alert.classes().find((name) => /--(info|warning)$/.test(name))),
    ).toEqual(['ui-alert--info', 'ui-alert--warning'])
    expect(spoken()).toContain(en['insights.load.finding.timedOutCallsTitle'])
  })

  it('says that the counters are old where only they are not answered, and nothing twice where the measurements are old too', async () => {
    const now = START + 6 * MINUTE
    const view = await findings(serverLoad(), { now, complete: false, oldCountersAt: now - 4 * MINUTE })
    expect(view.findAll('.ui-alert').map((alert) => alert.text())).toEqual([
      'No current counters, they were last read 4 minutes ago. The server has not answered the new request yet.',
    ])
    expect(view.get('.ui-alert').classes()).toContain('ui-alert--info')
    expect(view.get('[role="status"]').text()).toBe(en['insights.load.countersStaleSpoken'])
    await view.setProps({ now: START + 12 * MINUTE })
    expect(view.findAll('.ui-alert').map((alert) => alert.text())).toEqual([
      expect.stringContaining('No current measurement'),
    ])
    expect(view.get('[role="status"]').text()).toBe(en['insights.load.staleSpoken'])
  })

  it('leaves the reason to the error when the load cannot be read', async () => {
    expect(
      (await findings(serverLoad(), { now: START + 12 * MINUTE, complete: false, loadFailed: true }))
        .find('.ui-alert')
        .exists(),
    ).toBe(false)
  })

  it('announces the findings politely, and again only when another one comes or one goes', async () => {
    const stalled = (longest: number) =>
      serverLoad({ recent: [1, 2, 3].map((minute) => loadSample(minute, { loopDelayMaxMs: longest })) })
    const view = await findings(stalled(1200))
    const spoken = () => view.get('[role="status"]').text()
    expect(view.find('[role="alert"]').exists()).toBe(false)
    const first = spoken()
    expect(first).toContain(en['insights.load.finding.stallTitle'])
    await view.setProps({ load: stalled(3400) })
    expect(view.get('.ui-alert').text()).toContain('3.4 sec')
    expect(spoken()).toBe(first)
    await view.setProps({ load: serverLoad() })
    expect(spoken()).toBe(en['insights.load.ok'])
    expect(view.findAll('[role="status"]')).toHaveLength(1)
  })
})

describe('the atomic groups', () => {
  it('puts the group that held longest first and marks what is over its bound', async () => {
    wrapper = await mountSuspended(InsightsGroups, {
      props: {
        marked: null,
        groups: [
          groupStats(),
          groupStats({
            pipeline: 'importRows',
            holdMaxMs: 1500,
            failed: { begin: 1, commit: 1, rollback: 0, timeout: 2 },
          }),
        ],
      },
    })
    const [first, second] = wrapper.findAll('tbody tr')
    expect(first?.findAll('td').map((cell) => cell.text())).toEqual([
      'importRows',
      '1',
      '12',
      '0',
      '2',
      '2',
      '8 ms',
      '21 ms',
      '1.5 sec',
      '4 ms',
    ])
    expect(first?.findAll('.ui-badge').map((badge) => badge.text())).toEqual(['2', '1.5 sec'])
    expect(second?.find('.ui-badge').exists()).toBe(false)
  })

  it('marks a time from just over one second on', async () => {
    wrapper = await mountSuspended(InsightsGroups, {
      props: {
        marked: null,
        groups: [groupStats({ holdMaxMs: 1001 }), groupStats({ pipeline: 'importRows', holdMaxMs: 1000 })],
      },
    })
    expect(wrapper.findAll('tbody tr').map((row) => row.findAll('.ui-badge').length)).toEqual([1, 0])
  })

  it('says when no group ran yet', async () => {
    wrapper = await mountSuspended(InsightsGroups, { props: { marked: null, groups: [] } })
    expect(wrapper.get('.ui-empty').text()).toBe(en['insights.groups.empty'])
  })
})
