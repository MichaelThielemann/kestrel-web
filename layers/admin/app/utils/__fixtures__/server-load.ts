import type { InsightsGroupStats, InsightsLoad, InsightsLoadSample, InsightsPipeline, InsightsStats } from '#kestrel-admin/types/api'

export const MINUTE = 60_000
export const START = 1_760_000_000_000
export const MB = 1024 * 1024

/** The sample that ends `minute` minutes after the start, of a calm server. */
export function loadSample(minute: number, patch: Partial<InsightsLoadSample> = {}): InsightsLoadSample {
  return { at: START + minute * MINUTE, ms: MINUTE, rssBytes: 200 * MB, heapUsedBytes: 90 * MB, externalBytes: 12 * MB, cpuShare: 0.1, loopShare: 0.1, loopDelayP99Ms: 2, loopDelayMaxMs: 30, groupShare: 0.05, busyShare: 0.08, timedOutCalls: 0, abortedGroups: 0, ...patch }
}

/** The load of a calm server five minutes after its start; `recent` stands for the whole time unless `sinceStart` is given. */
export function serverLoad(patch: Partial<InsightsLoad> = {}): InsightsLoad {
  const recent = patch.recent ?? [1, 2, 3, 4, 5].map((minute) => loadSample(minute))
  return { limitBytes: 512 * MB, peakRssBytes: 210 * MB, waits: { count: 40_000, over10Ms: 90, timedOut: 0, totalMs: 4000, maxMs: 48 }, groupShareOver50: 0, sinceStart: recent, ...patch, recent }
}

/** An atomic group far from its bounds. */
export function groupStats(patch: Partial<InsightsGroupStats> = {}): InsightsGroupStats {
  return { pipeline: 'updatePage', group: 1, count: 12, rollbacks: 0, failed: { begin: 0, commit: 0, rollback: 0, timeout: 0 }, holdP50Ms: 8, holdP95Ms: 21, holdMaxMs: 60, waitMaxMs: 4, ...patch }
}

/** The counters of a server that ran two pipelines, `listPages` for longer than `login`. */
export function liveCounters(patch: Partial<Pick<InsightsStats, 'groups' | 'pipelines' | 'steps'>> = {}): Pick<InsightsStats, 'groups' | 'pipelines' | 'steps'> {
  const timing = { count: 3, failed: 0, errors: 0, p50Ms: 2, p95Ms: 4 }
  return {
    groups: [groupStats()],
    pipelines: [{ name: 'listPages', ...timing, maxMs: 1900, lastAt: START }, { name: 'login', ...timing, maxMs: 9, lastAt: START }],
    steps: [
      { pipeline: 'listPages', step: 'authn.requireUser', ...timing, maxMs: 3 },
      { pipeline: 'listPages', step: 'content.list:pages', ...timing, maxMs: 1880 },
      { pipeline: 'updatePage', step: 'content.update:pages', ...timing, maxMs: 700 },
    ],
    ...patch,
  }
}

/** A pipeline of the manifest with its steps in order, each given as its spec, or as spec and number of its atomic group. */
export function manifestPipeline(name: string, steps: readonly (string | [spec: string, group: number])[]): InsightsPipeline {
  return {
    name,
    steps: steps.map((step) => {
      const [spec, atomic] = typeof step === 'string' ? [step] : step
      return { spec, name: spec, module: 'content/default', description: { summary: '', reads: [], writes: [] }, ...(atomic === undefined ? {} : { atomic }) }
    }),
  }
}
