import { useInsights } from '#kestrel-admin/composables/useInsights'
import { isStale } from '#kestrel-admin/utils/insights-load'

const STATS_EVERY_MS = 5000
const LOAD_EVERY_MS = 60_000

/**
 * Polls the live tab while it is open: the counters every five seconds, and once a minute the server load, which gets a
 * new sample that often. The load is not polled in a hidden tab and is read at once when the tab is seen again. It is
 * also read when the counters come from a process started later, and what the process before measured is not returned
 * any more.
 */
export function useInsightsLive() {
  const { stats, statsError, loadStats, serverLoad, serverLoadError, loadServerLoad } = useInsights()

  const inFlight = ref(false)
  const loadInFlight = ref(false)
  const lastUpdatedAt = ref<number | null>(null)
  const loadReadAt = ref<number | null>(null)
  const startedAt = ref<number | null>(null)
  const clock = ref(0)
  const clockAhead = ref<number | null>(null)
  const timers: ReturnType<typeof setInterval>[] = []
  let restarts = 0

  async function readStats(background = false) {
    if (inFlight.value) return
    inFlight.value = true
    try {
      const read = await loadStats({ background })
      if (!read) return
      clock.value = Date.now()
      lastUpdatedAt.value = clock.value
      clockAhead.value = read.generatedAt - clock.value
      const known = startedAt.value
      if (known !== null && read.process.startedAt <= known) return
      startedAt.value = read.process.startedAt
      if (known === null) return
      restarts += 1
      loadReadAt.value = null
      void readLoad(true)
    } finally {
      inFlight.value = false
    }
  }

  async function readLoad(background = false) {
    if (loadInFlight.value) return
    loadInFlight.value = true
    const asked = restarts
    try {
      const read = await loadServerLoad({ background })
      clock.value = Date.now()
      if (read && asked === restarts) loadReadAt.value = clock.value
    } finally {
      loadInFlight.value = false
    }
    if (asked !== restarts) await readLoad(true)
  }

  async function poll() {
    await readStats(true)
    clock.value = Date.now()
  }

  async function refresh() {
    await Promise.all([readStats(), readLoad()])
  }

  function onVisibility() {
    if (document.hidden) return
    clock.value = Date.now()
    void readLoad(true)
  }

  onMounted(() => {
    void refresh()
    timers.push(
      setInterval(() => {
        void poll()
      }, STATS_EVERY_MS),
      setInterval(() => {
        if (!document.hidden) void readLoad(true)
      }, LOAD_EVERY_MS),
    )
    document.addEventListener('visibilitychange', onVisibility, { passive: true })
  })
  onUnmounted(() => {
    for (const timer of timers.splice(0)) clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibility)
  })

  const load = computed(() => (loadReadAt.value === null ? null : serverLoad.value))
  const countersStale = computed(() => lastUpdatedAt.value !== null && isStale(lastUpdatedAt.value, clock.value))

  return {
    stats,
    statsError,
    /** The load read last; null before the first read since the tab was opened or the server restarted. */
    serverLoad: load,
    serverLoadError,
    /** Whether the load is being read and there is neither one to show nor a failure to report. */
    loadPending: computed(() => loadInFlight.value && load.value === null && !serverLoadError.value),
    inFlight,
    lastUpdatedAt,
    /** The time of the browser, which moves on with every poll of the counters, also with one that fails or does not end. */
    clock,
    /** When the server started, from the newest process that answered. */
    startedAt,
    /** The time of the server, which goes on while no read succeeds; without its counters at least the time since the newest sample. */
    serverNow: computed(() => {
      if (clockAhead.value !== null) return clock.value + clockAhead.value
      const last = load.value?.recent.at(-1)
      return last === undefined || loadReadAt.value === null ? null : last.at + clock.value - loadReadAt.value
    }),
    /** Whether both the counters and the load were read, neither failed since, and the counters are not old because their read does not end. */
    complete: computed(
      () =>
        lastUpdatedAt.value !== null &&
        !countersStale.value &&
        load.value !== null &&
        !statsError.value &&
        !serverLoadError.value,
    ),
    /** Whether the counters are old because the read of new ones does not end. */
    countersOld: computed(() => countersStale.value && inFlight.value && !statsError.value),
    refresh,
  }
}
