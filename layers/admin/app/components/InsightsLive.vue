<script setup lang="ts">
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { formatMs, formatUptime } from '#kestrel-admin/utils/insights-format'
import { useInsightsLive } from '#kestrel-admin/composables/useInsightsLive'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ manifest: InsightsManifest }>()
const { t, lang } = useT()
const { stats, statsError, serverLoad, serverLoadError, inFlight, lastUpdatedAt, loadReadAt, refresh } = useInsightsLive()

const placeholderKeys = ['insights.uptime', 'insights.pid', 'insights.activeRuns', 'insights.totalRuns', 'insights.failedRuns', 'insights.errorRuns']
</script>

<template>
  <section class="insights-live">
    <KestrelUiAlert variant="info" band>{{ t('insights.perProcess') }}</KestrelUiAlert>
    <KestrelUiAlert v-if="statsError" variant="error" band><KestrelUiMessageLines :text="statsError" /></KestrelUiAlert>
    <KestrelUiAlert v-if="serverLoadError" variant="error" band><KestrelUiMessageLines :text="serverLoadError" /></KestrelUiAlert>
    <KestrelInsightsLoadFindings v-if="serverLoad && (stats || statsError)" :load="serverLoad" :groups="stats?.groups ?? []" :now="loadReadAt" />

    <KestrelUiPanel :title="t('insights.liveStatsLabel')" flush>
      <template v-if="lastUpdatedAt" #status>
        <span class="insights-live__updated"><KestrelUiRelativeTime :at="lastUpdatedAt"><template #default="{ relative }">{{ t('insights.lastUpdated', { time: relative }) }}</template></KestrelUiRelativeTime></span>
      </template>
      <template #actions>
        <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" :loading="inFlight" @click="refresh()">{{ t('insights.refresh') }}</KestrelUiButton>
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

    <KestrelInsightsLoad v-if="serverLoad" :load="serverLoad" :now="loadReadAt" :uptime-ms="stats?.process.uptimeMs ?? null" />

    <template v-if="stats">
      <KestrelInsightsFailures :failures="stats.recentFailures" />

      <KestrelUiPanel :title="t('insights.colPipelines')" flush>
        <KestrelUiTableScroll :label="t('insights.colPipelines')">
          <KestrelUiTable class="insights-table" stack>
            <template #head>
              <th scope="col">{{ t('insights.colPipeline') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colRuns') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colFailed') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colErrors') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colP50') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colP95') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colMax') }}</th>
              <th scope="col">{{ t('insights.colLastRun') }}</th>
            </template>
            <template #body>
              <tr v-for="p in stats.pipelines" :key="p.name">
                <td><KestrelInsightsName :name="p.name" /></td>
                <td data-numeric>{{ p.count }}</td>
                <td data-numeric>{{ p.failed }}</td>
                <td data-numeric>{{ p.errors }}</td>
                <td data-numeric>{{ formatMs(p.p50Ms, lang) }}</td>
                <td data-numeric>{{ formatMs(p.p95Ms, lang) }}</td>
                <td data-numeric>{{ formatMs(p.maxMs, lang) }}</td>
                <td><KestrelUiRelativeTime :at="p.lastAt" /></td>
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
              <th scope="col" data-numeric>{{ t('insights.colRuns') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colFailed') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colErrors') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colP50') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colP95') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colMax') }}</th>
            </template>
            <template #body>
              <tr v-for="s in stats.steps" :key="`${s.pipeline}:${s.step}`">
                <td>{{ s.pipeline }}</td>
                <td><KestrelUiCode plain>{{ s.step }}</KestrelUiCode></td>
                <td data-numeric>{{ s.count }}</td>
                <td data-numeric>{{ s.failed }}</td>
                <td data-numeric>{{ s.errors }}</td>
                <td data-numeric>{{ formatMs(s.p50Ms, lang) }}</td>
                <td data-numeric>{{ formatMs(s.p95Ms, lang) }}</td>
                <td data-numeric>{{ formatMs(s.maxMs, lang) }}</td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </KestrelUiPanel>

      <KestrelInsightsGroups :groups="stats.groups" />

      <KestrelUiPanel :title="t('insights.eventsTitle')" flush>
        <KestrelUiEmptyState v-if="stats.events.length === 0" icon="activity" :title="t('insights.noEvents')" />
        <KestrelUiTableScroll v-else :label="t('insights.eventsTitle')">
          <KestrelUiTable class="insights-table" stack>
            <template #head>
              <th scope="col">{{ t('insights.colEvent') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colCount') }}</th>
              <th scope="col">{{ t('insights.colLast') }}</th>
            </template>
            <template #body>
              <tr v-for="e in stats.events" :key="e.name">
                <td>{{ e.name }}</td>
                <td data-numeric>{{ e.count }}</td>
                <td><KestrelUiRelativeTime :at="e.lastAt" /></td>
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
  }
}
</style>
