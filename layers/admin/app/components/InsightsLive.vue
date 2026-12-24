<script setup lang="ts">
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { formatMs, formatUptime } from '#kestrel-admin/utils/insights-format'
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

const placeholderKeys = ['insights.uptime', 'insights.pid', 'insights.activeRuns', 'insights.totalRuns', 'insights.failedRuns', 'insights.errorRuns']
</script>

<template>
  <section class="insights-live">
    <KestrelUiAlert variant="info" band>{{ t('insights.perProcess') }}</KestrelUiAlert>
    <KestrelUiAlert v-if="statsError" variant="error" band><KestrelUiMessageLines :text="statsError" /></KestrelUiAlert>

    <KestrelUiPanel :title="t('insights.liveStatsLabel')" flush>
      <template v-if="lastUpdatedAt" #status>
        <span class="insights-live__updated"><KestrelUiRelativeTime :at="lastUpdatedAt" inline><template #default="{ relative }">{{ t('insights.lastUpdated', { time: relative }) }}</template></KestrelUiRelativeTime></span>
      </template>
      <template #actions>
        <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" :loading="inFlight" @click="refresh">{{ t('insights.refresh') }}</KestrelUiButton>
      </template>
      <KestrelUiStatStrip v-if="stats" :label="t('insights.liveStatsLabel')">
        <KestrelUiStat :label="t('insights.uptime')" :value="formatUptime(stats.process.uptimeMs, lang)" />
        <KestrelUiStat :label="t('insights.pid')" :value="stats.process.pid" />
        <KestrelUiStat :label="t('insights.activeRuns')" :value="stats.runs.active" />
        <KestrelUiStat :label="t('insights.totalRuns')" :value="stats.runs.total" />
        <KestrelUiStat :label="t('insights.failedRuns')" :value="stats.runs.failed" />
        <KestrelUiStat :label="t('insights.errorRuns')" :value="stats.runs.errors" />
      </KestrelUiStatStrip>
      <KestrelUiStatStrip v-else-if="!statsError" :label="t('insights.liveStatsLabel')" busy :busy-label="t('dash.loading')" :done-label="t('dash.loaded')">
        <KestrelUiStat v-for="key in placeholderKeys" :key="key" :label="t(key)" :value="null" loading />
      </KestrelUiStatStrip>
    </KestrelUiPanel>

    <template v-if="stats">
      <KestrelInsightsFailures :failures="stats.recentFailures" />

      <KestrelUiPanel :title="t('insights.colPipelines')" flush>
        <KestrelUiTableScroll :label="t('insights.colPipelines')">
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
                <td><KestrelUiRelativeTime :at="p.lastAt" stacked /></td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </KestrelUiPanel>

      <KestrelUiPanel :title="t('insights.colSteps')" flush>
        <KestrelUiTableScroll :label="t('insights.colSteps')">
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
                <td><KestrelUiCode plain>{{ s.step }}</KestrelUiCode></td>
                <td class="insights-num">{{ s.count }}</td>
                <td class="insights-num">{{ s.failed }}</td>
                <td class="insights-num">{{ s.errors }}</td>
                <td class="insights-num">{{ formatMs(s.p50Ms, lang) }}</td>
                <td class="insights-num">{{ formatMs(s.p95Ms, lang) }}</td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </KestrelUiPanel>

      <KestrelUiPanel :title="t('insights.eventsTitle')" flush>
        <KestrelUiEmptyText v-if="stats.events.length === 0" class="insights-live__empty">{{ t('insights.noEvents') }}</KestrelUiEmptyText>
        <KestrelUiTableScroll v-else :label="t('insights.eventsTitle')">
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
                <td><KestrelUiRelativeTime :at="e.lastAt" stacked /></td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </KestrelUiPanel>

      <KestrelUiPanel :title="t('insights.rateLimitTitle')" flush>
        <KestrelUiEmptyText v-if="stats.ratelimit.length === 0" class="insights-live__empty">{{ t('insights.noRateLimitBuckets') }}</KestrelUiEmptyText>
        <KestrelUiTableScroll v-else :label="t('insights.rateLimitTitle')">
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
                <td><KestrelUiRelativeTime :at="b.resetAt" stacked /></td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </KestrelUiPanel>
    </template>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-live {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    min-height: 0;

    &__updated {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__empty {
      padding: var(--k-space-8) var(--k-space-12);
    }
  }
}
</style>
