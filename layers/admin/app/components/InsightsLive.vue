<script setup lang="ts">
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { formatMs, formatUptime } from '#kestrel-admin/utils/insights-format'
import { humanizeRelativeTime } from '#kestrel-admin/utils/humanize'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useInsights } from '#kestrel-admin/composables/useInsights'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ manifest: InsightsManifest }>()
const { t, lang } = useT()
const { stats, statsError, loadStats } = useInsights()

const inFlight = ref(false)
const lastUpdatedAt = ref<number | null>(null)
let timer: ReturnType<typeof setInterval> | null = null

async function refresh(background = false) {
  if (inFlight.value) return
  inFlight.value = true
  try {
    const s = await loadStats({ background })
    if (s) lastUpdatedAt.value = Date.now()
  } finally {
    inFlight.value = false
  }
}

onMounted(() => {
  void refresh()
  timer = setInterval(() => { void refresh(true) }, 5000)
})
onUnmounted(() => {
  if (timer !== null) clearInterval(timer)
  timer = null
})

const { formatDateTime } = useAdminFormat()
function absolute(ms: number | null): string { return ms === null ? '—' : formatDateTime(ms) }
function relative(ms: number | null): string { return ms === null ? '—' : humanizeRelativeTime(ms, lang.value) }
</script>

<template>
  <section class="insights-live">
    <KestrelUiAlert variant="info">{{ t('insights.perProcess') }}</KestrelUiAlert>
    <KestrelUiAlert v-if="statsError" variant="error">{{ statsError }}</KestrelUiAlert>

    <div class="insights-live__bar">
      <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" :loading="inFlight" @click="refresh">
        {{ t('insights.refresh') }}
      </KestrelUiButton>
      <span v-if="lastUpdatedAt" class="insights-live__updated" :title="absolute(lastUpdatedAt)">{{ t('insights.lastUpdated', { time: relative(lastUpdatedAt) }) }}</span>
    </div>

    <template v-if="stats">
      <div class="insights-live__stats">
        <div class="insights-live__stat">
          <span class="insights-live__stat-label">{{ t('insights.uptime') }}</span>
          <span class="insights-live__stat-value">{{ formatUptime(stats.process.uptimeMs, lang) }}</span>
        </div>
        <div class="insights-live__stat">
          <span class="insights-live__stat-label">{{ t('insights.pid') }}</span>
          <span class="insights-live__stat-value">{{ stats.process.pid }}</span>
        </div>
        <div class="insights-live__stat">
          <span class="insights-live__stat-label">{{ t('insights.activeRuns') }}</span>
          <span class="insights-live__stat-value">{{ stats.runs.active }}</span>
        </div>
        <div class="insights-live__stat">
          <span class="insights-live__stat-label">{{ t('insights.totalRuns') }}</span>
          <span class="insights-live__stat-value">{{ stats.runs.total }}</span>
        </div>
        <div class="insights-live__stat">
          <span class="insights-live__stat-label">{{ t('insights.failedRuns') }}</span>
          <span class="insights-live__stat-value">{{ stats.runs.failed }}</span>
        </div>
        <div class="insights-live__stat">
          <span class="insights-live__stat-label">{{ t('insights.errorRuns') }}</span>
          <span class="insights-live__stat-value">{{ stats.runs.errors }}</span>
        </div>
      </div>

      <KestrelInsightsFailures :failures="stats.recentFailures ?? []" />

      <div class="insights-live__section">
        <h2 class="insights-live__title">{{ t('insights.colPipelines') }}</h2>
        <KestrelUiTableScroll class="u-scroll" :label="t('insights.colPipelines')">
          <KestrelUiTable class="insights-table" stack>
            <template #head>
              <th scope="col">{{ t('insights.colPipeline') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colRuns') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colFailed') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colErrors') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colP50') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colP95') }}</th>
              <th scope="col">{{ t('insights.colLastRun') }}</th>
            </template>
            <template #body>
              <tr v-for="p in stats.pipelines" :key="p.name">
                <td><KestrelInsightsName :name="p.name" /></td>
                <td class="insights-num">{{ p.count }}</td>
                <td class="insights-num">{{ p.failed }}</td>
                <td class="insights-num">{{ p.errors }}</td>
                <td class="insights-num">{{ formatMs(p.p50Ms, lang) }}</td>
                <td class="insights-num">{{ formatMs(p.p95Ms, lang) }}</td>
                <td :title="absolute(p.lastAt)">{{ relative(p.lastAt) }}</td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </div>

      <div class="insights-live__section">
        <h2 class="insights-live__title">{{ t('insights.colSteps') }}</h2>
        <KestrelUiTableScroll class="u-scroll" :label="t('insights.colSteps')">
          <KestrelUiTable class="insights-table" stack>
            <template #head>
              <th scope="col">{{ t('insights.colPipeline') }}</th>
              <th scope="col">{{ t('insights.colSteps') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colRuns') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colFailed') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colErrors') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colP50') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colP95') }}</th>
            </template>
            <template #body>
              <tr v-for="s in stats.steps" :key="`${s.pipeline}:${s.step}`">
                <td>{{ s.pipeline }}</td>
                <td><code>{{ s.step }}</code></td>
                <td class="insights-num">{{ s.count }}</td>
                <td class="insights-num">{{ s.failed }}</td>
                <td class="insights-num">{{ s.errors }}</td>
                <td class="insights-num">{{ formatMs(s.p50Ms, lang) }}</td>
                <td class="insights-num">{{ formatMs(s.p95Ms, lang) }}</td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </div>

      <div class="insights-live__section">
        <h2 class="insights-live__title">{{ t('insights.eventsTitle') }}</h2>
        <div v-if="stats.events.length === 0" class="insights-live__empty">{{ t('insights.noEvents') }}</div>
        <KestrelUiTableScroll v-else class="u-scroll" :label="t('insights.eventsTitle')">
          <KestrelUiTable class="insights-table" stack>
            <template #head>
              <th scope="col">{{ t('insights.colEvent') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colCount') }}</th>
              <th scope="col">{{ t('insights.colLast') }}</th>
            </template>
            <template #body>
              <tr v-for="e in stats.events" :key="e.name">
                <td>{{ e.name }}</td>
                <td class="insights-num">{{ e.count }}</td>
                <td :title="absolute(e.lastAt)">{{ relative(e.lastAt) }}</td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </div>

      <div class="insights-live__section">
        <h2 class="insights-live__title">{{ t('insights.rateLimitTitle') }}</h2>
        <div v-if="stats.ratelimit.length === 0" class="insights-live__empty">{{ t('insights.noRateLimitBuckets') }}</div>
        <KestrelUiTableScroll v-else class="u-scroll" :label="t('insights.rateLimitTitle')">
          <KestrelUiTable class="insights-table" stack>
            <template #head>
              <th scope="col">{{ t('insights.colKey') }}</th>
              <th scope="col" class="insights-num">{{ t('insights.colRemaining') }}</th>
              <th scope="col">{{ t('insights.colResetAt') }}</th>
            </template>
            <template #body>
              <tr v-for="b in stats.ratelimit" :key="b.key">
                <td>{{ b.key }}</td>
                <td class="insights-num">{{ b.remaining }}</td>
                <td :title="absolute(b.resetAt)">{{ relative(b.resetAt) }}</td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </div>
    </template>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-live {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);
    overflow-y: auto;
    min-height: 0;

    &__bar {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);
      flex-wrap: wrap;
    }

    &__updated {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__stats {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-10);
    }

    &__stat {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
      min-width: 6rem;
    }
    &__stat-label {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }
    &__stat-value {
      font-weight: var(--k-weight-medium);
    }

    &__title {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      margin: 0 0 var(--k-space-6);
    }

    &__empty {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
  }
}
</style>
