<script setup lang="ts">
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { formatMs, formatUptime } from '#kestrel-admin/utils/insights-format'
import { useInsightsLive } from '#kestrel-admin/composables/useInsightsLive'
import { liveRowAttrs, useLiveRows } from '#kestrel-admin/composables/useLiveRows'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { liveRowKey, type LiveCounters } from '#kestrel-admin/utils/insights-load'

defineProps<{ manifest: InsightsManifest }>()
const { t, lang } = useT()
const {
  stats,
  statsError,
  serverLoad,
  serverLoadError,
  loadPending,
  inFlight,
  lastUpdatedAt,
  clock,
  startedAt,
  serverNow,
  complete,
  countersOld,
  refresh,
} = useInsightsLive()
const { has } = useCapabilities()
const tracksReferences = computed(() => has('brokenReferences') || has('brokenLinks'))
const content = ref<{ load: (background?: boolean) => Promise<void> } | null>(null)
const refreshAll = () => Promise.all([refresh(), content.value?.load()])
const root = ref<HTMLElement | null>(null)
const { marked, show, back } = useLiveRows(() => root.value)

const NO_COUNTERS: LiveCounters = { groups: [], pipelines: [], steps: [] }

const placeholderKeys = [
  'insights.uptime',
  'insights.pid',
  'insights.activeRuns',
  'insights.totalRuns',
  'insights.failedRuns',
  'insights.errorRuns',
]
</script>

<template>
  <section ref="root" class="insights-live" tabindex="-1">
    <KestrelUiAlert variant="info" band>{{ t('insights.perProcess') }}</KestrelUiAlert>
    <KestrelUiAlert v-if="statsError" variant="error" band><KestrelUiMessageLines :text="statsError" /></KestrelUiAlert>
    <KestrelUiAlert v-if="serverLoadError" variant="error" band
      ><KestrelUiMessageLines :text="serverLoadError"
    /></KestrelUiAlert>
    <KestrelInsightsLoadFindings
      v-if="serverLoad && (stats || statsError)"
      :load="serverLoad"
      :counters="stats ?? NO_COUNTERS"
      :pipelines="manifest.pipelines"
      :now="serverNow"
      :complete="complete"
      :load-failed="Boolean(serverLoadError)"
      :old-counters-at="countersOld ? (stats?.generatedAt ?? null) : null"
      @show="show"
    />

    <KestrelUiPanel :title="t('insights.liveStatsLabel')" flush>
      <template v-if="lastUpdatedAt" #status>
        <span class="insights-live__updated"
          ><KestrelUiRelativeTime :at="lastUpdatedAt" :now="clock"
            ><template #default="{ relative }">{{
              t('insights.lastUpdated', { time: relative })
            }}</template></KestrelUiRelativeTime
          ></span
        >
      </template>
      <template #actions>
        <KestrelUiButton
          type="button"
          variant="secondary"
          size="sm"
          icon="rotate-cw"
          :loading="inFlight"
          @click="refreshAll()"
          >{{ t('insights.refresh') }}</KestrelUiButton
        >
      </template>
      <KestrelUiStatStrip v-if="stats" :label="t('insights.liveStatsLabel')">
        <KestrelUiStat :label="t('insights.uptime')" :value="formatUptime(stats.process.uptimeMs, lang)" />
        <KestrelUiStat :label="t('insights.pid')" :value="stats.process.pid" />
        <KestrelUiStat :label="t('insights.activeRuns')" :value="stats.runs.active" />
        <KestrelUiStat :label="t('insights.totalRuns')" :value="stats.runs.total" />
        <KestrelUiStat :label="t('insights.failedRuns')" :value="stats.runs.failed" />
        <KestrelUiStat :label="t('insights.errorRuns')" :value="stats.runs.errors" />
      </KestrelUiStatStrip>
      <KestrelUiStatStrip
        v-else-if="!statsError"
        :label="t('insights.liveStatsLabel')"
        busy
        :busy-label="t('dash.loading')"
        :done-label="t('dash.loaded')"
      >
        <KestrelUiStat v-for="key in placeholderKeys" :key="key" :label="t(key)" :value="null" loading />
      </KestrelUiStatStrip>
    </KestrelUiPanel>

    <KestrelInsightsContent v-if="tracksReferences" ref="content" />

    <KestrelInsightsLoad
      v-if="serverLoad || loadPending"
      :load="serverLoad"
      :now="serverNow"
      :uptime-ms="stats?.process.uptimeMs ?? null"
      :started-at="startedAt"
    />

    <template v-if="stats">
      <KestrelInsightsFailures :failures="stats.recentFailures" />

      <KestrelUiPanel :title="t('insights.colPipelines')" flush>
        <KestrelUiTableScroll :label="t('insights.colPipelines')">
          <KestrelUiTable class="insights-table" stack>
            <template #head>
              <th scope="col">{{ t('insights.colPipeline') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colRuns') }}</th>
              <th scope="col" class="ui-table__col--nowrap" data-numeric>{{ t('insights.colFailed') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colErrors') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colP50') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colP95') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colMax') }}</th>
              <th scope="col">{{ t('insights.colLastRun') }}</th>
            </template>
            <template #body>
              <tr v-for="p in stats.pipelines" :key="p.name" v-bind="liveRowAttrs(liveRowKey.pipeline(p), marked)">
                <td class="ui-table__cell--code">
                  <KestrelInsightsRowName :name="p.name" :marked="marked === liveRowKey.pipeline(p)" @back="back" />
                </td>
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
              <th scope="col" class="ui-table__col--nowrap" data-numeric>{{ t('insights.colFailed') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colErrors') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colP50') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colP95') }}</th>
              <th scope="col" data-numeric>{{ t('insights.colMax') }}</th>
            </template>
            <template #body>
              <tr
                v-for="s in stats.steps"
                :key="`${s.pipeline}:${s.step}`"
                v-bind="liveRowAttrs(liveRowKey.step(s), marked)"
              >
                <td class="ui-table__cell--code">
                  <KestrelInsightsRowName :name="s.pipeline" :marked="marked === liveRowKey.step(s)" @back="back" />
                </td>
                <td class="ui-table__cell--code"><KestrelInsightsName :name="s.step" /></td>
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

      <KestrelInsightsGroups :groups="stats.groups" :marked="marked" @back="back" />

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
                <td class="ui-table__cell--code"><KestrelUiBreakableText :text="e.name" /></td>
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
    outline: none;

    &__updated {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
  }
}
</style>
