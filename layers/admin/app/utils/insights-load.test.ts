import { describe, expect, it } from 'vitest'
import type { InsightsGroupStats, InsightsLoad, InsightsLoadSample } from '#kestrel-admin/types/api'
import { groupStats as group, liveCounters as counters, loadSample as sample, MB, MINUTE, serverLoad as load, START } from './__fixtures__/server-load'
import { currentSample, loadFindings, loadSeries, minutesOver } from './insights-load'

const kinds = (over: InsightsLoad, groups: InsightsGroupStats[] = []) => loadFindings(over, counters({ groups }), null).map((finding) => finding.kind)
const cutOff = (timeout: number) => ({ begin: 0, commit: 0, rollback: 0, timeout })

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

  it('begins at the start of the server where the first entry is merged, since its length leaves out what was not measured', () => {
    const merged = [sample(8, { ms: 6 * MINUTE }), sample(16, { ms: 8 * MINUTE })]
    expect(loadSeries(load({ sinceStart: merged }), 'start', null, START)).toMatchObject({ from: START, gaps: [{ from: START, to: START + 8 * MINUTE, ms: 2 * MINUTE }] })
    expect(loadSeries(load({ sinceStart: merged }), 'start', null)).toMatchObject({ from: START + 2 * MINUTE, gaps: [] })
    expect(loadSeries(load(), 'start', null, START - 9000)).toMatchObject({ from: START - 9000, gaps: [] })
    expect(loadSeries(load(), 'hour', null, START - 9 * MINUTE)?.from).toBe(START)
  })

  it('says how long one entry stands for once entries are merged, a gap in one included', () => {
    expect(loadSeries(load(), 'start', null)?.mergedMs).toBeNull()
    expect(loadSeries(load({ sinceStart: [sample(4, { ms: 4 * MINUTE }), sample(8, { ms: MINUTE })] }), 'start', null)?.mergedMs).toBe(4 * MINUTE)
  })

  it('joins the samples on both sides of a clock that was set back, so that the curve never runs backwards', () => {
    const back = 30 * MINUTE
    const recent = [sample(1), sample(2), sample(3, { at: START + 3 * MINUTE - back }), sample(4, { at: START + 4 * MINUTE - back })]
    const series = loadSeries(load({ recent }), 'hour', START + 4 * MINUTE - back)
    expect(series).toMatchObject({ from: START - back, to: START + 4 * MINUTE - back, gaps: [] })
    expect(series?.points.map((point) => point.at)).toEqual([1, 2, 3, 4].map((minute) => START + minute * MINUTE - back))
    expect(loadSeries(load({ recent }), 'start', null, START)?.from).toBe(START - back)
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

  it('reports a peak near the limit after the memory went down again, while it lies in the last 60 minutes', () => {
    const recent = [sample(1, { rssBytes: 480 * MB }), sample(2)]
    expect(loadFindings(load({ peakRssBytes: 500 * MB, recent }), counters(), START + 60 * MINUTE)).toEqual([{ kind: 'memoryPeak', bytes: 480 * MB, limitBytes: 512 * MB }])
    expect(loadFindings(load({ peakRssBytes: 500 * MB, recent }), counters(), START + 61 * MINUTE)).toEqual([])
    expect(loadFindings(load({ peakRssBytes: 500 * MB }), counters(), null)).toEqual([])
  })

  it('reads the minutes of the last 60 minutes only, however long ago the server measured last', () => {
    const recent = [1, 2, 3, 4].map((minute) => sample(minute, { loopShare: 0.95 }))
    expect(loadFindings(load({ recent }), counters(), START + 61 * MINUTE)).toMatchObject([{ kind: 'loop', minutes: 3, of: 3 }])
    expect(loadFindings(load({ recent }), counters(), START + 62 * MINUTE)).toEqual([])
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
    expect(loadFindings(load({ recent }), counters(), null)).toMatchObject([{ kind: 'stall', minutes: 3, of: 4, longestMs: 3400 }])
  })

  it('says nothing about waits, whose share is only known since the start', () => {
    expect(kinds(load({ waits: { count: 40_000, over10Ms: 20_000, timedOut: 9, totalMs: 0, maxMs: 5000 } }))).toEqual([])
  })

  it('reports a single call that gave up in the last 60 minutes, and none of an earlier hour', () => {
    const waits = { count: 100, over10Ms: 1, timedOut: 7, totalMs: 10, maxMs: 5000 }
    const recent = [sample(1, { timedOutCalls: 2 }), sample(2), sample(3, { timedOutCalls: 1 }), sample(4)]
    expect(loadFindings(load({ waits, recent }), counters(), START + 5 * MINUTE)).toMatchObject([{ kind: 'timedOutCalls', count: 3, lastAt: START + 3 * MINUTE }])
    expect(loadFindings(load({ waits, recent }), counters(), START + 62 * MINUTE)).toMatchObject([{ kind: 'timedOutCalls', count: 1 }])
    expect(loadFindings(load({ waits, recent }), counters(), START + 63 * MINUTE)).toEqual([])
    expect(loadFindings(load({ waits }), counters(), START + 5 * MINUTE)).toEqual([])
  })

  it('reports groups aborted in the last 60 minutes, names the one aborted most often since the start and counts the others', () => {
    const slow = group({ pipeline: 'importRows', holdMaxMs: 1800 })
    const aborted = group({ pipeline: 'rebuildPaths', holdMaxMs: 900, failed: { begin: 2, commit: 0, rollback: 0, timeout: 1 } })
    const cutOnce = group({ pipeline: 'restorePage', group: 2, holdMaxMs: 5000, failed: cutOff(2) })
    const groups = [slow, cutOnce, aborted]
    const recent = [sample(1), sample(2, { abortedGroups: 1 }), sample(3)]
    expect(loadFindings(load({ recent }), counters({ groups }), null)).toMatchObject([{ kind: 'abortedGroups', count: 1, lastAt: START + 2 * MINUTE, group: aborted, others: 1 }])
    expect(loadFindings(load({ recent }), counters({ groups: [slow] }), null)).toMatchObject([{ kind: 'abortedGroups', group: null, others: 0, step: null }])
    expect(kinds(load(), groups)).toEqual([])
  })

  it('names the entry that ran longest since the start, where the counters are there', () => {
    const recent = [1, 2, 3].map((minute) => sample(minute, { loopShare: 0.97, loopDelayMaxMs: 1500, groupShare: 0.8 }))
    const groups = [group(), group({ pipeline: 'importRows', group: 2, holdMaxMs: 640 })]
    expect(loadFindings(load({ recent }), counters({ groups }), null)).toMatchObject([
      { kind: 'loop', pipeline: { name: 'listPages' } },
      { kind: 'stall', step: { pipeline: 'listPages', step: 'content.list:pages' } },
      { kind: 'queue', group: { pipeline: 'importRows', group: 2 } },
    ])
    expect(loadFindings(load({ recent }), { groups: [], pipelines: [], steps: [] }, null)).toMatchObject([{ pipeline: null }, { step: null }, { group: null }])
  })

  it('names none that is too short to be the cause', () => {
    const stalled = (ms: number) => loadFindings(load({ recent: [1, 2, 3].map((minute) => sample(minute, { loopDelayMaxMs: ms })) }), counters(), null)
    expect(stalled(1880)).toMatchObject([{ step: { step: 'content.list:pages' } }])
    expect(stalled(1881)).toMatchObject([{ step: null }])

    const cut = (holdMaxMs: number, failed = cutOff(1)) => loadFindings(load({ recent: [sample(1, { abortedGroups: 1 })] }), counters({ groups: [group({ holdMaxMs, failed })] }), null)
    expect(cut(700)).toMatchObject([{ step: { step: 'content.update:pages' } }])
    expect(cut(701)).toMatchObject([{ step: null }])
    expect(cut(700, { begin: 1, commit: 0, rollback: 0, timeout: 0 })).toMatchObject([{ step: null }])

    const waited = (maxMs: number) => loadFindings(load({ waits: { count: 9, over10Ms: 1, timedOut: 1, totalMs: maxMs, maxMs }, recent: [sample(1, { timedOutCalls: 1 })] }), counters({ groups: [group({ holdMaxMs: 5000 })] }), null)
    expect(waited(5000)).toMatchObject([{ group: { pipeline: 'updatePage' } }])
    expect(waited(5001)).toMatchObject([{ group: null }])
  })

  it('puts what can end the server first, then what failed', () => {
    const recent = [1, 2, 3].map((minute) => sample(minute, { rssBytes: 500 * MB, loopShare: 0.97, loopDelayMaxMs: 1500, groupShare: 0.8, timedOutCalls: 1, abortedGroups: 1 }))
    expect(kinds(load({ recent, peakRssBytes: 505 * MB }), [group({ failed: cutOff(3) })])).toEqual(['memory', 'abortedGroups', 'timedOutCalls', 'loop', 'stall', 'queue'])
  })
})

describe('minutesOver', () => {
  const recent = [sample(1, { groupShare: 0.6, loopShare: 0.9 }), sample(2, { groupShare: 0.5, rssBytes: 436 * MB })]

  it('counts the minutes over each warning level', () => {
    const over = load({ groupShareOver50: 12, recent, sinceStart: recent })
    expect((['memory', 'loop', 'held'] as const).map((key) => minutesOver(over, 'hour', key))).toEqual([1, 1, 1])
    expect(minutesOver(load({ recent, limitBytes: null }), 'hour', 'memory')).toBe(0)
  })

  it('knows since the start only what the server counted once entries are merged', () => {
    const merged = load({ groupShareOver50: 12, recent, sinceStart: [sample(8, { ms: 8 * MINUTE, loopShare: 0.95 })] })
    expect((['memory', 'loop', 'held'] as const).map((key) => minutesOver(merged, 'start', key))).toEqual([null, null, 12])
    expect(minutesOver(load({ recent, sinceStart: recent }), 'start', 'loop')).toBe(1)
  })
})
