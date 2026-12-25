import type { InsightsGroupStats, InsightsLoad, InsightsLoadSample, InsightsStats } from '#kestrel-admin/types/api'

/** The warning levels of the live tab; shares are fractions. */
export const LOAD_BOUNDS = {
  memoryShare: 0.85,
  loopShare: 0.9,
  loopDelayMs: 1000,
  groupShare: 0.5,
  slowWaitShare: 0.05,
  holdMs: 1000,
} as const

const MINUTE_MS = 60_000
const MINUTES_TO_REPORT = 3
const WAITS_TO_TELL = 1000
const CLOCK_TOLERANCE_MS = 5000
const STALE_AFTER_MS = 3 * MINUTE_MS

export type LoadRange = 'hour' | 'start'

/** The counters the findings name an entry of. */
export type LiveCounters = Pick<InsightsStats, 'groups' | 'pipelines' | 'steps'>

type PipelineCounter = InsightsStats['pipelines'][number]
type StepCounter = InsightsStats['steps'][number]

/** A stretch without a measurement. Around a merged entry only the length `ms` of the gap is known, so the stretch is longer. */
export interface LoadGap { from: number; to: number; ms: number }

/** A sample with the time its line starts at: the end of the one before, or later after a gap. `at` is its end by the clock of the newest sample. */
export interface LoadPoint { from: number; at: number; sample: InsightsLoadSample }

export interface LoadSeries {
  from: number
  to: number
  points: LoadPoint[]
  gaps: LoadGap[]
  /** The longest time one entry stands for once entries are merged, whose shares then are averages; null while each is one sample. */
  mergedMs: number | null
}

/** A value over its warning level, with what a sentence about it needs; an entry is null when the counters hold none. */
export type LoadFinding =
  | { kind: 'memory' | 'memoryPeak'; bytes: number; limitBytes: number }
  | { kind: 'groupTimeout'; group: InsightsGroupStats; others: number; step: StepCounter | null }
  | { kind: 'waitTimeout'; count: number; group: InsightsGroupStats | null }
  | { kind: 'loop'; minutes: number; of: number; pipeline: PipelineCounter | null }
  | { kind: 'stall'; minutes: number; of: number; longestMs: number; step: StepCounter | null }
  | { kind: 'queue'; minutes: number; of: number; group: InsightsGroupStats | null }
  | { kind: 'waits'; share: number; group: InsightsGroupStats | null }

const isStale = (at: number, now: number | null): boolean => now !== null && now - at > STALE_AFTER_MS

/** The newest sample; null when there is none or when it is so old at `now`, the time of the server, that it does not speak of the present. */
export function currentSample(load: InsightsLoad, now: number | null): InsightsLoadSample | null {
  const last = load.recent.at(-1)
  return last === undefined || isStale(last.at, now) ? null : last
}

function endsByNewestClock(samples: readonly InsightsLoadSample[]): number[] {
  const ends = samples.map((sample) => sample.at)
  let ahead = 0
  for (let i = samples.length - 2; i >= 0; i -= 1) {
    const next = samples[i + 1]
    const sample = samples[i]
    if (next === undefined || sample === undefined) continue
    const overlap = sample.at - (next.at - next.ms)
    if (overlap > CLOCK_TOLERANCE_MS) ahead += overlap
    ends[i] = sample.at - ahead
  }
  return ends
}

function mergedMsOf(samples: readonly InsightsLoadSample[]): number | null {
  const most = Math.max(0, ...samples.map((sample) => sample.ms))
  return most > 1.5 * MINUTE_MS ? most : null
}

/** The samples of a range with the stretches nothing was measured in; null before the first sample. `startedAt` is the start of the server. */
export function loadSeries(load: InsightsLoad, range: LoadRange, now: number | null, startedAt: number | null = null): LoadSeries | null {
  const samples = range === 'hour' ? load.recent : load.sinceStart
  const ends = endsByNewestClock(samples)
  const [first] = samples
  const [firstEnd] = ends
  const to = ends.at(-1)
  if (first === undefined || firstEnd === undefined || to === undefined) return null
  const firstBegin = firstEnd - first.ms
  const from = range === 'start' && startedAt !== null ? Math.min(startedAt, firstBegin) : firstBegin
  const gaps: LoadGap[] = []
  const points = samples.map((sample, i): LoadPoint => {
    const at = ends[i] ?? sample.at
    const before = i === 0 ? from : ends[i - 1] ?? from
    const missing = at - before - sample.ms
    if (missing <= (i === 0 ? MINUTE_MS : CLOCK_TOLERANCE_MS)) return { from: before, at, sample }
    const begin = range === 'hour' ? at - sample.ms : at
    gaps.push({ from: before, to: begin, ms: missing })
    return { from: begin, at, sample }
  })
  const mergedMs = mergedMsOf(samples)
  if (now === null || !isStale(to, now)) return { from, to, points, gaps, mergedMs }
  gaps.push({ from: to, to: now, ms: now - to })
  return { from, to: now, points, gaps, mergedMs }
}

const OVER: Readonly<Record<'memory' | 'loop' | 'held', (sample: InsightsLoadSample, load: InsightsLoad) => boolean>> = {
  memory: (sample, { limitBytes }) => limitBytes !== null && sample.rssBytes >= limitBytes * LOAD_BOUNDS.memoryShare,
  loop: (sample) => sample.loopShare >= LOAD_BOUNDS.loopShare,
  held: (sample) => sample.groupShare > LOAD_BOUNDS.groupShare,
}

/** How many minutes of a range a value was over its warning level; null where merged entries do not tell. */
export function minutesOver(load: InsightsLoad, range: LoadRange, key: keyof typeof OVER): number | null {
  if (range === 'start' && mergedMsOf(load.sinceStart) !== null) return key === 'held' ? load.groupShareOver50 : null
  return (range === 'hour' ? load.recent : load.sinceStart).filter((sample) => OVER[key](sample, load)).length
}

/** The share of waits longer than 10 ms; 0 without any. */
export function slowWaitShare({ waits }: InsightsLoad): number {
  return waits.count === 0 ? 0 : waits.over10Ms / waits.count
}

function longest<T>(entries: readonly T[], ms: (entry: T) => number): T | null {
  return entries.reduce<T | null>((found, entry) => (ms(entry) > (found === null ? 0 : ms(found)) ? entry : found), null)
}

function memoryFinding(load: InsightsLoad, now: number | null): LoadFinding[] {
  const { limitBytes, peakRssBytes } = load
  if (limitBytes === null) return []
  const current = currentSample(load, now)
  if (current !== null && OVER.memory(current, load)) return [{ kind: 'memory', bytes: current.rssBytes, limitBytes }]
  return peakRssBytes >= limitBytes * LOAD_BOUNDS.memoryShare ? [{ kind: 'memoryPeak', bytes: peakRssBytes, limitBytes }] : []
}

function groupFinding({ groups, steps }: LiveCounters): LoadFinding[] {
  const [group, ...others] = groups.filter((entry) => entry.failed.timeout > 0).sort((a, b) => b.failed.timeout - a.failed.timeout || b.holdMaxMs - a.holdMaxMs)
  if (group === undefined) return []
  return [{ kind: 'groupTimeout', group, others: others.length, step: longest(steps.filter((step) => step.pipeline === group.pipeline), (step) => step.maxMs) }]
}

/** What of the load is over its warning level, the most serious first: what can end the server, then what failed, then what is slow. */
export function loadFindings(load: InsightsLoad, counters: LiveCounters, now: number | null): LoadFinding[] {
  const { recent, waits } = load
  const of = recent.length
  const group = longest(counters.groups, (entry) => entry.holdMaxMs)
  const findings = [...memoryFinding(load, now), ...groupFinding(counters)]
  if (waits.timedOut > 0) findings.push({ kind: 'waitTimeout', count: waits.timedOut, group })
  const busy = minutesOver(load, 'hour', 'loop') ?? 0
  if (busy >= MINUTES_TO_REPORT) findings.push({ kind: 'loop', minutes: busy, of, pipeline: longest(counters.pipelines, (entry) => entry.maxMs) })
  const stalled = recent.filter((sample) => sample.loopDelayMaxMs >= LOAD_BOUNDS.loopDelayMs)
  if (stalled.length >= MINUTES_TO_REPORT) findings.push({ kind: 'stall', minutes: stalled.length, of, longestMs: Math.max(...stalled.map((sample) => sample.loopDelayMaxMs)), step: longest(counters.steps, (entry) => entry.maxMs) })
  const held = minutesOver(load, 'hour', 'held') ?? 0
  const share = slowWaitShare(load)
  if (held >= MINUTES_TO_REPORT) findings.push({ kind: 'queue', minutes: held, of, group })
  else if (waits.count >= WAITS_TO_TELL && share > LOAD_BOUNDS.slowWaitShare) findings.push({ kind: 'waits', share, group })
  return findings
}

/** The key of the row that shows an entry of the counters, which a finding leads to. */
export const liveRowKey = {
  pipeline: (entry: Pick<PipelineCounter, 'name'>) => `pipeline:${entry.name}`,
  step: (entry: Pick<StepCounter, 'pipeline' | 'step'>) => `step:${entry.pipeline}:${entry.step}`,
  group: (entry: Pick<InsightsGroupStats, 'pipeline' | 'group'>) => `group:${entry.pipeline}:${entry.group}`,
} as const
