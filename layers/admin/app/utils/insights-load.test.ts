import { describe, expect, it } from 'vitest'
import type { InsightsGroupStats, InsightsLoad, InsightsLoadSample } from '#kestrel-admin/types/api'
import { groupStats as group, loadSample as sample, MB, MINUTE, serverLoad as load, START } from './__fixtures__/server-load'
import { currentSample, groupOverBound, loadFindings, loadSeries, minutesOver } from './insights-load'

const kinds = (over: InsightsLoad, groups: InsightsGroupStats[] = []) => loadFindings(over, groups, null).map((finding) => finding.kind)

describe('loadSeries', () => {
  it('is nothing before the first sample', () => {
    expect(loadSeries(load({ recent: [] }), 'hour', null)).toBeNull()
  })

  it('joins samples that follow each other and allows some seconds between the two clocks', () => {
    const series = loadSeries(load({ recent: [sample(1), sample(2, { at: START + 2 * MINUTE + 4000 }), sample(3)] }), 'hour', null)
    expect(series).toMatchObject({ from: START, to: START + 3 * MINUTE, gaps: [] })
    expect(series?.points.map((point) => point.from)).toEqual([START, START + MINUTE, START + 2 * MINUTE + 4000])
  })

  it('puts a gap of the last hour before the sample that follows it, which began at its end less its length', () => {
    const series = loadSeries(load({ recent: [sample(1), sample(6)] }), 'hour', null)
    expect(series?.gaps).toEqual([{ from: START + MINUTE, to: START + 5 * MINUTE, ms: 4 * MINUTE }])
    expect(series?.points[1]?.from).toBe(START + 5 * MINUTE)
  })

  it('marks the whole stretch between two merged samples, because only the length of the gap is known', () => {
    const merged = [sample(8, { ms: 8 * MINUTE }), sample(16, { ms: 5 * MINUTE })]
    const series = loadSeries(load({ sinceStart: merged }), 'start', null)
    expect(series?.gaps).toEqual([{ from: START + 8 * MINUTE, to: START + 16 * MINUTE, ms: 3 * MINUTE }])
    expect(series?.points[1]?.from).toBe(START + 16 * MINUTE)
  })

  it('ends in a gap when the server has measured nothing for more than three minutes', () => {
    const stale = loadSeries(load(), 'hour', START + 9 * MINUTE)
    expect(stale?.gaps).toEqual([{ from: START + 5 * MINUTE, to: START + 9 * MINUTE, ms: 4 * MINUTE }])
    expect(stale?.to).toBe(START + 9 * MINUTE)
    expect(loadSeries(load(), 'hour', START + 7 * MINUTE)).toMatchObject({ gaps: [], to: START + 5 * MINUTE })
  })
})

describe('currentSample', () => {
  it('is the newest one, and none once it is too old to speak of now', () => {
    expect(currentSample(load(), START + 6 * MINUTE)?.at).toBe(START + 5 * MINUTE)
    expect(currentSample(load(), null)?.at).toBe(START + 5 * MINUTE)
    expect(currentSample(load(), START + 9 * MINUTE)).toBeNull()
    expect(currentSample(load({ recent: [] }), START)).toBeNull()
  })
})

describe('loadFindings', () => {
  it('finds nothing in a calm server', () => {
    expect(kinds(load(), [group()])).toEqual([])
  })

  it('reports the memory from 85 % of the limit on, and never without one', () => {
    const at = (rssBytes: number, limitBytes: number | null = 1000) => kinds(load({ limitBytes, peakRssBytes: rssBytes, recent: [sample(1, { rssBytes })] }))
    expect(at(849)).toEqual([])
    expect(at(850)).toEqual(['memory'])
    expect(at(990, null)).toEqual([])
  })

  it('reports a peak near the limit after the memory went down again', () => {
    expect(loadFindings(load({ peakRssBytes: 480 * MB }), [], null)).toEqual([{ kind: 'memoryPeak', bytes: 480 * MB, limitBytes: 512 * MB }])
  })

  it('takes a minute over its bound three times before it counts', () => {
    const over = (patch: Partial<InsightsLoadSample>, times: number) => kinds(load({ recent: [1, 2, 3, 4, 5].map((minute) => sample(minute, minute <= times ? patch : {})) }))
    expect(over({ loopShare: 0.9 }, 2)).toEqual([])
    expect(over({ loopShare: 0.9 }, 3)).toEqual(['loop'])
    expect(over({ loopDelayMaxMs: 1000 }, 2)).toEqual([])
    expect(over({ loopDelayMaxMs: 1000 }, 3)).toEqual(['stall'])
    expect(over({ groupShare: 0.5 }, 5)).toEqual([])
    expect(over({ groupShare: 0.51 }, 3)).toEqual(['queue'])
  })

  it('names the measured minutes it speaks of and the worst of them', () => {
    const recent = [sample(1, { loopDelayMaxMs: 1200 }), sample(2, { loopDelayMaxMs: 3400 }), sample(3, { loopDelayMaxMs: 1000 }), sample(4)]
    expect(loadFindings(load({ recent }), [], null)).toEqual([{ kind: 'stall', minutes: 3, of: 4, longestMs: 3400 }])
  })

  it('reports waits when over 5 % took longer than 10 ms, once there are enough of them to tell', () => {
    const waits = (count: number, over10Ms: number) => kinds(load({ waits: { count, over10Ms, timedOut: 0, totalMs: 0, maxMs: 90 } }))
    expect(waits(1000, 50)).toEqual([])
    expect(waits(1000, 51)).toEqual(['waits'])
    expect(waits(999, 500)).toEqual([])
    expect(waits(0, 0)).toEqual([])
  })

  it('names one group, the one cut off most often, else the one that held longest, and counts the others', () => {
    const slow = group({ pipeline: 'importRows', holdMaxMs: 1800 })
    const slower = group({ pipeline: 'restorePage', group: 2, holdMaxMs: 2500 })
    const cut = group({ pipeline: 'rebuildPaths', holdMaxMs: 900, failed: { begin: 0, commit: 0, rollback: 0, timeout: 2 } })
    expect(loadFindings(load(), [group(), slow, slower], null)).toEqual([{ kind: 'groupHold', group: slower, others: 1 }])
    expect(loadFindings(load(), [slow, slower, cut], null)).toEqual([{ kind: 'groupTimeout', group: cut, others: 2 }])
    expect(groupOverBound(group({ holdMaxMs: 1000 }))).toBe(false)
  })

  it('puts what can end the server first', () => {
    const recent = [1, 2, 3].map((minute) => sample(minute, { rssBytes: 500 * MB, loopShare: 0.97, loopDelayMaxMs: 1500, groupShare: 0.8 }))
    expect(kinds(load({ recent, peakRssBytes: 505 * MB }), [group({ holdMaxMs: 1800 })])).toEqual(['memory', 'groupHold', 'loop', 'stall', 'queue'])
  })
})

describe('minutesOver', () => {
  it('counts the time in groups over a half for the last hour, and takes the count of the server since the start', () => {
    const over = load({ groupShareOver50: 12, recent: [sample(1, { groupShare: 0.6 }), sample(2, { groupShare: 0.5 })] })
    expect(minutesOver(over, 'hour')).toBe(1)
    expect(minutesOver(over, 'start')).toBe(12)
  })
})
