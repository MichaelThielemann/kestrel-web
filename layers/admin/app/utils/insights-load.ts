import type {
  InsightsGroupStats,
  InsightsLoad,
  InsightsLoadSample,
  InsightsPipeline,
  InsightsStats,
} from '#kestrel-admin/types/api'

/** The warning levels of the live tab; shares are fractions. */
export const LOAD_BOUNDS = {
  memoryShare: 0.85,
  loopShare: 0.9,
  loopDelayMs: 1000,
  groupShare: 0.5,
  holdMs: 1000,
} as const

const MINUTE_MS = 60_000
const MINUTES_TO_REPORT = 3
const HOUR_MS = 60 * MINUTE_MS
const CLOCK_TOLERANCE_MS = 5000
const STALE_AFTER_MS = 3 * MINUTE_MS

export type LoadRange = 'hour' | 'start'

/** The counters the findings name an entry of. */
export type LiveCounters = Pick<InsightsStats, 'groups' | 'pipelines' | 'steps'>

type PipelineCounter = InsightsStats['pipelines'][number]
type StepCounter = InsightsStats['steps'][number]

/** A stretch without a measurement. Around a merged entry only the length `ms` of the gap is known, so the stretch is longer. */
export interface LoadGap {
  from: number
  to: number
  ms: number
}

/** A sample with the time its line starts at: the end of the one before, or later after a gap. `at` is its end by the clock of the newest sample. */
export interface LoadPoint {
  from: number
  at: number
  sample: InsightsLoadSample
}

export interface LoadSeries {
  from: number
  to: number
  points: LoadPoint[]
  gaps: LoadGap[]
  /** The longest time one entry stands for once entries are merged, whose shares then are averages; null while each is one sample. */
  mergedMs: number | null
}

/**
 * What was wrong in the last 60 minutes, with what a sentence about it needs. The entry is the one of the counters that ran
 * or held longest since the start; null when there is none, or no step as long as the pause or the hold it would explain.
 */
export type LoadFinding =
  | { kind: 'memory' | 'memoryPeak'; bytes: number; limitBytes: number }
  | {
      kind: 'abortedGroups'
      count: number
      lastAt: number
      group: InsightsGroupStats | null
      others: number
      step: StepCounter | null
    }
  | { kind: 'timedOutCalls'; count: number; lastAt: number; group: InsightsGroupStats | null }
  | { kind: 'loop'; minutes: number; of: number; pipeline: PipelineCounter | null }
  | { kind: 'stall'; minutes: number; of: number; longestMs: number; step: StepCounter | null }
  | { kind: 'queue'; minutes: number; of: number; group: InsightsGroupStats | null }

/** Whether what was read or measured at `at` is too old at `now` to speak of the present. */
export function isStale(at: number, now: number | null): boolean {
  return now !== null && now - at > STALE_AFTER_MS
}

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
export function loadSeries(
  load: InsightsLoad,
  range: LoadRange,
  now: number | null,
  startedAt: number | null = null,
): LoadSeries | null {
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
    const before = i === 0 ? from : (ends[i - 1] ?? from)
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

const OVER: Readonly<Record<'memory' | 'loop' | 'held', (sample: InsightsLoadSample, load: InsightsLoad) => boolean>> =
  {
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

function longest<T>(entries: readonly T[], ms: (entry: T) => number, atLeast = 0): T | null {
  const found = entries.reduce<T | null>(
    (most, entry) => (ms(entry) > (most === null ? 0 : ms(most)) ? entry : most),
    null,
  )
  return found === null || ms(found) < atLeast ? null : found
}

function memoryFinding(hour: InsightsLoad, current: InsightsLoadSample | null): LoadFinding[] {
  const { limitBytes, recent } = hour
  if (limitBytes === null) return []
  if (current !== null && recent.includes(current) && OVER.memory(current, hour))
    return [{ kind: 'memory', bytes: current.rssBytes, limitBytes }]
  if (!recent.some((sample) => OVER.memory(sample, hour))) return []
  return [{ kind: 'memoryPeak', bytes: Math.max(...recent.map((sample) => sample.rssBytes)), limitBytes }]
}

function countedIn(
  recent: readonly InsightsLoadSample[],
  key: 'timedOutCalls' | 'abortedGroups',
): { count: number; lastAt: number } | null {
  const last = recent.findLast((sample) => sample[key] > 0)
  return last === undefined ? null : { count: recent.reduce((sum, sample) => sum + sample[key], 0), lastAt: last.at }
}

function stepsOnlyIn({ pipeline, group }: InsightsGroupStats, pipelines: readonly InsightsPipeline[]): Set<string> {
  const steps = pipelines.find((entry) => entry.name === pipeline)?.steps ?? []
  const elsewhere = new Set(steps.filter((step) => step.atomic !== group).map((step) => step.spec))
  return new Set(steps.map((step) => step.spec).filter((spec) => !elsewhere.has(spec)))
}

function slowestStepIn(
  group: InsightsGroupStats,
  steps: readonly StepCounter[],
  pipelines: readonly InsightsPipeline[],
): StepCounter | null {
  const inside = stepsOnlyIn(group, pipelines)
  return longest(
    steps.filter((entry) => entry.pipeline === group.pipeline && inside.has(entry.step)),
    (entry) => entry.maxMs,
    group.holdMaxMs,
  )
}

function abortedFinding(
  recent: readonly InsightsLoadSample[],
  { groups, steps }: LiveCounters,
  pipelines: readonly InsightsPipeline[],
): LoadFinding[] {
  const counted = countedIn(recent, 'abortedGroups')
  if (counted === null) return []
  const times = ({ failed }: InsightsGroupStats): number => failed.begin + failed.timeout
  const [group = null, ...others] = groups
    .filter((entry) => times(entry) > 0)
    .sort((a, b) => times(b) - times(a) || b.holdMaxMs - a.holdMaxMs)
  const step = group === null || group.failed.timeout === 0 ? null : slowestStepIn(group, steps, pipelines)
  return [{ kind: 'abortedGroups', ...counted, group, others: others.length, step }]
}

/**
 * What was wrong in the last 60 minutes before `now`, the time of the server, the most serious first: what can end the
 * server, then what failed, then what is slow. What lies further back is no finding, however high its number since the
 * start, and neither is a sample later than `now`, which a clock leaves behind that was set back. `pipelines` are those of
 * the manifest, which say what steps a group holds.
 */
export function loadFindings(
  load: InsightsLoad,
  counters: LiveCounters,
  now: number | null,
  pipelines: readonly InsightsPipeline[],
): LoadFinding[] {
  const recent =
    now === null
      ? load.recent
      : load.recent.filter((sample) => sample.at > now - HOUR_MS && sample.at <= now + CLOCK_TOLERANCE_MS)
  const hour = { ...load, recent }
  const of = recent.length
  const holdMs = (entry: InsightsGroupStats): number => entry.holdMaxMs
  const findings = [...memoryFinding(hour, currentSample(load, now)), ...abortedFinding(recent, counters, pipelines)]
  const timedOut = countedIn(recent, 'timedOutCalls')
  if (timedOut !== null) findings.push({ kind: 'timedOutCalls', ...timedOut, group: longest(counters.groups, holdMs) })
  const busy = minutesOver(hour, 'hour', 'loop') ?? 0
  if (busy >= MINUTES_TO_REPORT)
    findings.push({ kind: 'loop', minutes: busy, of, pipeline: longest(counters.pipelines, (entry) => entry.maxMs) })
  const stalls = recent.map((sample) => sample.loopDelayMaxMs).filter((ms) => ms >= LOAD_BOUNDS.loopDelayMs)
  const longestMs = Math.max(0, ...stalls)
  if (stalls.length >= MINUTES_TO_REPORT)
    findings.push({
      kind: 'stall',
      minutes: stalls.length,
      of,
      longestMs,
      step: longest(counters.steps, (entry) => entry.maxMs, longestMs),
    })
  const held = minutesOver(hour, 'hour', 'held') ?? 0
  if (held >= MINUTES_TO_REPORT)
    findings.push({ kind: 'queue', minutes: held, of, group: longest(counters.groups, holdMs) })
  return findings
}

/** The key of the row that shows an entry of the counters, which a finding leads to. */
export const liveRowKey = {
  pipeline: (entry: Pick<PipelineCounter, 'name'>) => `pipeline:${entry.name}`,
  step: (entry: Pick<StepCounter, 'pipeline' | 'step'>) => `step:${entry.pipeline}:${entry.step}`,
  group: (entry: Pick<InsightsGroupStats, 'pipeline' | 'group'>) => `group:${entry.pipeline}:${entry.group}`,
} as const
