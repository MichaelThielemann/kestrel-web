import type { InsightsGroupStats, InsightsLoad, InsightsLoadSample } from '#kestrel-admin/types/api'

/** The bounds from which the live tab reports a value; shares are fractions. */
export const LOAD_BOUNDS = {
  memoryShare: 0.85,
  loopShare: 0.9,
  loopDelayMs: 1000,
  groupShare: 0.5,
  slowWaitShare: 0.05,
  holdMs: 1000,
} as const

const MINUTES_TO_REPORT = 3
const WAITS_TO_TELL = 1000
const CLOCK_TOLERANCE_MS = 5000
const STALE_AFTER_MS = 3 * 60_000

export type LoadRange = 'hour' | 'start'

/** A stretch without a measurement. Between two merged samples only the length `ms` of the gap is known, so the stretch is longer. */
export interface LoadGap { from: number; to: number; ms: number }

/** A sample with the time its line starts at: the end of the one before, or later after a gap. */
export interface LoadPoint { from: number; sample: InsightsLoadSample }

export interface LoadSeries { from: number; to: number; points: LoadPoint[]; gaps: LoadGap[] }

/** A value over its bound, with what a sentence about it needs. */
export type LoadFinding =
  | { kind: 'memory' | 'memoryPeak'; bytes: number; limitBytes: number }
  | { kind: 'groupTimeout' | 'groupHold'; group: InsightsGroupStats; others: number }
  | { kind: 'loop'; minutes: number; of: number }
  | { kind: 'stall'; minutes: number; of: number; longestMs: number }
  | { kind: 'queue'; minutes: number; of: number }
  | { kind: 'waits'; share: number }

const isStale = (at: number, now: number | null): boolean => now !== null && now - at > STALE_AFTER_MS

/** The newest sample; null when there is none or when the server, whose time `now` is, has measured nothing since for so long that it does not speak of now. */
export function currentSample(load: InsightsLoad, now: number | null): InsightsLoadSample | null {
  const last = load.recent.at(-1)
  return last === undefined || isStale(last.at, now) ? null : last
}

/** The samples of a range with the stretches nothing was measured in; null before the first sample. */
export function loadSeries(load: InsightsLoad, range: LoadRange, now: number | null): LoadSeries | null {
  const samples = range === 'hour' ? load.recent : load.sinceStart
  const first = samples[0]
  const last = samples.at(-1)
  if (first === undefined || last === undefined) return null
  const gaps: LoadGap[] = []
  const points = samples.map((sample, i): LoadPoint => {
    const before = samples[i - 1]
    if (before === undefined) return { from: sample.at - sample.ms, sample }
    const missing = sample.at - before.at - sample.ms
    if (missing <= CLOCK_TOLERANCE_MS) return { from: before.at, sample }
    const from = range === 'hour' ? sample.at - sample.ms : sample.at
    gaps.push({ from: before.at, to: from, ms: missing })
    return { from, sample }
  })
  if (now === null || !isStale(last.at, now)) return { from: first.at - first.ms, to: last.at, points, gaps }
  gaps.push({ from: last.at, to: now, ms: now - last.at })
  return { from: first.at - first.ms, to: now, points, gaps }
}

/** How many minutes of a range the atomic groups held the store for more than half of the time. */
export function minutesOver(load: InsightsLoad, range: LoadRange): number {
  return range === 'start' ? load.groupShareOver50 : load.recent.filter((sample) => sample.groupShare > LOAD_BOUNDS.groupShare).length
}

/** The share of waits longer than 10 ms; 0 without any. */
export function slowWaitShare({ waits }: InsightsLoad): number {
  return waits.count === 0 ? 0 : waits.over10Ms / waits.count
}

/** Whether a group held the store for over a second or was cut off at the time limit. */
export function groupOverBound(group: InsightsGroupStats): boolean {
  return group.failed.timeout > 0 || group.holdMaxMs > LOAD_BOUNDS.holdMs
}

function memoryFinding(load: InsightsLoad, now: number | null): LoadFinding[] {
  const { limitBytes, peakRssBytes } = load
  if (limitBytes === null) return []
  const near = (bytes: number) => bytes >= limitBytes * LOAD_BOUNDS.memoryShare
  const current = currentSample(load, now)
  if (current !== null && near(current.rssBytes)) return [{ kind: 'memory', bytes: current.rssBytes, limitBytes }]
  return near(peakRssBytes) ? [{ kind: 'memoryPeak', bytes: peakRssBytes, limitBytes }] : []
}

function groupFinding(groups: readonly InsightsGroupStats[]): LoadFinding[] {
  const [worst, ...others] = groups.filter(groupOverBound).sort((a, b) => b.failed.timeout - a.failed.timeout || b.holdMaxMs - a.holdMaxMs)
  if (worst === undefined) return []
  return [{ kind: worst.failed.timeout > 0 ? 'groupTimeout' : 'groupHold', group: worst, others: others.length }]
}

/** What of the load is over its bound, the most serious first: what can end the server, then what fails, then what is slow. */
export function loadFindings(load: InsightsLoad, groups: readonly InsightsGroupStats[], now: number | null): LoadFinding[] {
  const { recent } = load
  const of = recent.length
  const findings = [...memoryFinding(load, now), ...groupFinding(groups)]
  const busy = recent.filter((sample) => sample.loopShare >= LOAD_BOUNDS.loopShare).length
  if (busy >= MINUTES_TO_REPORT) findings.push({ kind: 'loop', minutes: busy, of })
  const stalled = recent.filter((sample) => sample.loopDelayMaxMs >= LOAD_BOUNDS.loopDelayMs)
  if (stalled.length >= MINUTES_TO_REPORT) findings.push({ kind: 'stall', minutes: stalled.length, of, longestMs: Math.max(...stalled.map((sample) => sample.loopDelayMaxMs)) })
  const held = minutesOver(load, 'hour')
  const share = slowWaitShare(load)
  if (held >= MINUTES_TO_REPORT) findings.push({ kind: 'queue', minutes: held, of })
  else if (load.waits.count >= WAITS_TO_TELL && share > LOAD_BOUNDS.slowWaitShare) findings.push({ kind: 'waits', share })
  return findings
}
