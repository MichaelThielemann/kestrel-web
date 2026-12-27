const MINUTE = 60_000
const MB = 1024 * 1024

export type LoadState = 'normal' | 'gap' | 'high' | 'empty' | 'aborted' | 'abortedEarlier'

interface Sample {
  at: number
  ms: number
  rssBytes: number
  heapUsedBytes: number
  externalBytes: number
  cpuShare: number
  loopShare: number
  loopDelayP99Ms: number
  loopDelayMaxMs: number
  groupShare: number
  busyShare: number
  timedOutCalls: number
  abortedGroups: number
}

function repeatableNoise(minute: number, salt: number): number {
  const value = Math.sin(minute * 12.9898 + salt * 78.233) * 43758.5453
  return value - Math.floor(value)
}

const TIMED_OUT_CALLS = 7
const ABORTED_GROUPS = 3

const ABORTED_MINUTES_AGO: Readonly<Partial<Record<LoadState, number>>> = { high: 12, aborted: 25, abortedEarlier: 200 }

function sampleAt(at: number, minute: number, minutesAgo: number, state: LoadState): Sample {
  const aborted = minutesAgo === ABORTED_MINUTES_AGO[state]
  const n = (salt: number): number => repeatableNoise(minute, salt)
  const wave = (Math.sin(minute / 9) + 1) / 2
  const high = state === 'high'
  const busy = high ? 0.72 + 0.26 * wave : 0.06 + 0.16 * wave
  const heap = (high ? 210 + ((minute + 39) % 40) * 1.4 : 96 + (minute % 25) * 1.6) + 9 * n(1)
  return {
    at,
    ms: MINUTE,
    rssBytes: Math.round((heap + (high ? 178 : 112) + 10 * wave + 6 * n(2)) * MB),
    heapUsedBytes: Math.round(heap * MB),
    externalBytes: Math.round((high ? 58 : 21 + 6 * n(3)) * MB),
    cpuShare: busy * (1.15 + 0.2 * n(4)),
    loopShare: Math.min(0.995, busy + 0.05 * n(5)),
    loopDelayP99Ms: high ? 60 + 90 * n(6) : 3 + 6 * n(6),
    loopDelayMaxMs: high && n(7) > 0.75 ? 1000 + 1600 * n(8) : (high ? 240 : 24) + 90 * n(8),
    groupShare: high ? 0.3 + 0.34 * wave + 0.1 * n(9) : 0.03 + 0.08 * wave * n(9),
    busyShare: high ? 0.5 + 0.35 * wave : 0.05 + 0.12 * wave,
    timedOutCalls: aborted ? TIMED_OUT_CALLS : 0,
    abortedGroups: aborted ? ABORTED_GROUPS : 0,
  }
}

const MISSING: readonly [first: number, last: number][] = [
  [60 * 26, 60 * 26 + 40],
  [60 * 48 - 34, 60 * 48 - 26],
  [60 * 48 - 9, 60 * 48 - 7],
]

/** The answer of `GET /admin/insights/load` two days after the start; `gap` leaves minutes out, `empty` is the first minute after a start. */
export function loadAnswer(
  state: LoadState,
  now: number,
): {
  limitBytes: number
  peakRssBytes: number
  waits: Record<'count' | 'over10Ms' | 'timedOut' | 'totalMs' | 'maxMs', number>
  groupShareOver50: number
  recent: Sample[]
  sinceStart: Sample[]
} {
  const minutes = state === 'empty' ? 0 : 60 * 48
  const measured: Sample[] = []
  for (let minute = 1; minute <= minutes; minute += 1) {
    if (state === 'gap' && MISSING.some(([first, last]) => minute >= first && minute <= last)) continue
    measured.push(sampleAt(now - (minutes - minute) * MINUTE - 20_000, minute, minutes - minute, state))
  }
  const sinceStart: Sample[] = []
  for (let i = 0; i < measured.length; i += 16) {
    const part = measured.slice(i, i + 16)
    const most = (field: keyof Sample): number => Math.max(...part.map((sample) => sample[field]))
    const sum = (field: keyof Sample): number => part.reduce((all, sample) => all + sample[field], 0)
    const mean = (field: keyof Sample): number => sum(field) / part.length
    sinceStart.push({
      at: most('at'),
      ms: part.length * MINUTE,
      rssBytes: most('rssBytes'),
      heapUsedBytes: most('heapUsedBytes'),
      externalBytes: most('externalBytes'),
      cpuShare: mean('cpuShare'),
      loopShare: mean('loopShare'),
      loopDelayP99Ms: most('loopDelayP99Ms'),
      loopDelayMaxMs: most('loopDelayMaxMs'),
      groupShare: mean('groupShare'),
      busyShare: mean('busyShare'),
      timedOutCalls: sum('timedOutCalls'),
      abortedGroups: sum('abortedGroups'),
    })
  }
  const high = state === 'high'
  const timedOut = state in ABORTED_MINUTES_AGO ? TIMED_OUT_CALLS : 0
  return {
    limitBytes: 512 * MB,
    peakRssBytes: state === 'empty' ? 131 * MB : Math.max(...measured.map((sample) => sample.rssBytes)),
    waits: high
      ? { count: 412_806, over10Ms: 30_411, timedOut, totalMs: 1_904_212, maxMs: 4980 }
      : {
          count: state === 'empty' ? 214 : 88_240,
          over10Ms: state === 'empty' ? 0 : 371,
          timedOut,
          totalMs: 61_440,
          maxMs: state === 'empty' ? 4 : timedOut > 0 ? 4980 : 148,
        },
    groupShareOver50: measured.filter((sample) => sample.groupShare > 0.5).length,
    recent: measured.slice(-60),
    sinceStart,
  }
}

/** The counters of `GET /admin/insights/stats` for `pipelines`, given as name and steps. */
export function statsAnswer(
  state: LoadState,
  now: number,
  pipelines: readonly { name: string; steps: readonly string[] }[],
): Record<string, unknown> {
  const uptimeMs = state === 'empty' ? 38_000 : 48 * 60 * MINUTE
  const slow = state === 'high' ? 4 : 1
  const timing = (i: number, share: number): { p50Ms: number; p95Ms: number; maxMs: number } => {
    const p50Ms = Math.round((2 + 40 * repeatableNoise(i, 11) ** 3) * slow * share * 10) / 10
    return {
      p50Ms,
      p95Ms: Math.round(p50Ms * (2 + 2 * repeatableNoise(i, 12)) * 10) / 10,
      maxMs: Math.round(p50Ms * (4 + 30 * repeatableNoise(i, 13) ** 2) * 10) / 10,
    }
  }
  const counts = pipelines.map((_, i) => Math.ceil((state === 'empty' ? 6 : 4000) * repeatableNoise(i, 14) ** 4) + 1)
  const atomic = pipelines
    .filter(({ name }) => /^(create|update|publish|unpublish|restore|rebuild)/.test(name))
    .slice(0, 14)
  return {
    generatedAt: now,
    process: { pid: 17, startedAt: now - uptimeMs, uptimeMs },
    runs: {
      active: state === 'high' ? 23 : 1,
      total: counts.reduce((sum, count) => sum + count, 0),
      failed: state === 'high' ? 61 : 0,
      errors: state === 'high' ? 7 : 0,
    },
    pipelines: pipelines.map(({ name }, i) => ({
      name,
      count: counts[i],
      failed: state === 'high' && i % 9 === 0 ? Math.ceil(6 * repeatableNoise(i, 15)) : 0,
      errors: 0,
      ...timing(i, 1),
      lastAt: now - Math.round(repeatableNoise(i, 16) * Math.min(uptimeMs, 90 * MINUTE)),
    })),
    steps: pipelines.flatMap(({ name, steps }, i) =>
      steps.map((step, n) => ({
        pipeline: name,
        step,
        count: counts[i],
        failed: 0,
        errors: 0,
        ...timing(i * 10 + n, 1 / steps.length),
      })),
    ),
    groups: atomic.map(({ name }, i) => {
      const { p50Ms, p95Ms, maxMs } = timing(i + 100, 1.4)
      const cut = state in ABORTED_MINUTES_AGO && i === Math.min(2, atomic.length - 1)
      return {
        pipeline: name,
        group: 1,
        count: Math.ceil(900 * repeatableNoise(i, 17)),
        rollbacks: i % 4 === 0 ? 2 : 0,
        failed: { begin: 0, commit: 0, rollback: 0, timeout: cut ? ABORTED_GROUPS : 0 },
        holdP50Ms: p50Ms,
        holdP95Ms: p95Ms,
        holdMaxMs: cut ? 5004 : Math.min(maxMs, state === 'high' ? 2400 : 640),
        waitMaxMs: Math.round(maxMs / 3),
      }
    }),
    events:
      state === 'empty'
        ? []
        : [
            { name: 'content.updated', count: 214, lastAt: now - 4 * MINUTE },
            { name: 'auth.loggedIn', count: 38, lastAt: now - 11 * MINUTE },
            { name: 'media.uploaded', count: 17, lastAt: now - 52 * MINUTE },
          ],
    recentFailures: [],
  }
}
