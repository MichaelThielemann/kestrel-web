import { useInsights } from '#kestrel-admin/composables/useInsights'

const STATS_EVERY_MS = 5000
const LOAD_EVERY_MS = 60_000

/** Polls the live tab while it is open: the counters every five seconds, the server load once a minute, as often as it gets a new sample. */
export function useInsightsLive() {
  const { stats, statsError, loadStats, serverLoad, serverLoadError, loadServerLoad } = useInsights()

  const inFlight = ref(false)
  const loadInFlight = ref(false)
  const lastUpdatedAt = ref<number | null>(null)
  const clockAhead = ref<number | null>(null)
  const loadReadAt = ref<number | null>(null)
  const timers: ReturnType<typeof setInterval>[] = []

  async function readStats(background = false) {
    if (inFlight.value) return
    inFlight.value = true
    try {
      const read = await loadStats({ background })
      if (!read) return
      lastUpdatedAt.value = Date.now()
      clockAhead.value = read.generatedAt - lastUpdatedAt.value
    } finally {
      inFlight.value = false
    }
  }

  async function readLoad(background = false) {
    if (loadInFlight.value) return
    loadInFlight.value = true
    try {
      if (await loadServerLoad({ background })) loadReadAt.value = Date.now()
    } finally {
      loadInFlight.value = false
    }
  }

  async function refresh() {
    await Promise.all([readStats(), readLoad()])
  }

  onMounted(() => {
    void refresh()
    timers.push(setInterval(() => { void readStats(true) }, STATS_EVERY_MS), setInterval(() => { void readLoad(true) }, LOAD_EVERY_MS))
  })
  onUnmounted(() => {
    for (const timer of timers.splice(0)) clearInterval(timer)
  })

  return {
    stats,
    statsError,
    serverLoad,
    serverLoadError,
    inFlight,
    lastUpdatedAt,
    /** The time of the server when its load was read, which its samples are measured against; null until both were read. */
    loadReadAt: computed(() => (loadReadAt.value === null || clockAhead.value === null ? null : loadReadAt.value + clockAhead.value)),
    refresh,
  }
}
