<script setup lang="ts">
import type { InsightsLoad } from '#kestrel-admin/types/api'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useLoadCurves } from '#kestrel-admin/composables/useLoadCurves'
import { useT } from '#kestrel-admin/composables/useT'
import { humanizeRelativeTime } from '#kestrel-admin/utils/humanize'
import { formatMemory, formatMs, formatShare, formatStretch, formatUptime } from '#kestrel-admin/utils/insights-format'
import { currentSample, slowWaitShare, type LoadRange } from '#kestrel-admin/utils/insights-load'

const props = defineProps<{
  load: InsightsLoad | null
  now: number | null
  uptimeMs: number | null
  startedAt: number | null
}>()

const FIRST_SAMPLE_LATE_MS = 3 * 60_000
const FIGURES = ['memory', 'peak', 'cpu', 'loop', 'database', 'wait'] as const

const { t } = useT()
const { lang } = useAdminFormat()

const range = ref<LoadRange>('hour')
const view = ref<'curves' | 'table'>('curves')
const rangeOptions = computed(() => [
  { value: 'hour', label: t('insights.load.rangeHour') },
  { value: 'start', label: t('insights.load.rangeStart') },
])
const viewOptions = computed(() => [
  { value: 'curves', label: t('insights.load.viewCurves') },
  { value: 'table', label: t('insights.load.viewTable') },
])

function setRange(value: unknown) {
  if (value === 'hour' || value === 'start') range.value = value
}
function setView(value: unknown) {
  if (value === 'curves' || value === 'table') view.value = value
}

const { series, curves, missing, missingText, formatAt } = useLoadCurves(
  () => props.load,
  () => range.value,
  () => props.now,
  () => props.startedAt,
)
const emptyText = computed(() =>
  props.uptimeMs !== null && props.uptimeMs > FIRST_SAMPLE_LATE_MS
    ? t('insights.load.emptyLong', { time: formatUptime(props.uptimeMs, lang.value) })
    : t('insights.load.emptyHint'),
)

const figures = computed(() => {
  const share = (value: number) => formatShare(value, lang.value)
  const { load } = props
  if (!load) return []
  const { limitBytes, peakRssBytes, waits, recent } = load
  const ofLimit = (bytes: number) =>
    limitBytes === null
      ? t('insights.load.memoryNoLimit')
      : t('insights.load.memoryOf', { share: share(bytes / limitBytes), limit: formatMemory(limitBytes, lang.value) })
  const now = currentSample(load, props.now)
  const last = recent.at(-1)
  const stale =
    now === null && last !== undefined && props.now !== null
      ? t('insights.load.stale', { time: humanizeRelativeTime(last.at, lang.value, props.now) })
      : undefined
  return [
    { key: 'memory', value: now && formatMemory(now.rssBytes, lang.value), hint: now ? ofLimit(now.rssBytes) : stale },
    {
      key: 'peak',
      value: peakRssBytes === 0 ? null : formatMemory(peakRssBytes, lang.value),
      hint: t('insights.load.sinceStart'),
    },
    { key: 'cpu', value: now && share(now.cpuShare), hint: now ? t('insights.load.cpuHint') : stale },
    {
      key: 'loop',
      value: now && share(now.loopShare),
      hint: now ? t('insights.load.loopHint', { time: formatMs(now.loopDelayMaxMs, lang.value) }) : stale,
    },
    {
      key: 'database',
      value: now && share(now.busyShare),
      hint: now ? t('insights.load.databaseHint', { share: share(now.groupShare) }) : stale,
    },
    {
      key: 'wait',
      value: formatMs(waits.maxMs, lang.value),
      hint: t('insights.load.waitHint', { share: share(slowWaitShare(load)) }),
      warning: waits.timedOut > 0 ? t('insights.load.waitTimedOut', { count: waits.timedOut }) : null,
    },
  ]
})
</script>

<template>
  <KestrelUiPanel :title="t('insights.load.title')" flush>
    <template #help>{{ t('insights.load.help') }}</template>
    <template v-if="series" #actions>
      <KestrelUiButtonGroup
        :model-value="range"
        :options="rangeOptions"
        :aria-label="t('insights.load.range')"
        @update:model-value="setRange"
      />
      <KestrelUiButtonGroup
        :model-value="view"
        :options="viewOptions"
        :aria-label="t('insights.load.view')"
        @update:model-value="setView"
      />
    </template>
    <KestrelUiStatStrip v-if="!load" :label="t('insights.load.title')" busy>
      <KestrelUiStat v-for="key in FIGURES" :key="key" :label="t(`insights.load.${key}`)" :value="null" loading />
    </KestrelUiStatStrip>
    <KestrelUiEmptyState
      v-else-if="!series"
      icon="activity"
      :title="t('insights.load.empty')"
      :description="emptyText"
    />
    <template v-else>
      <KestrelUiStatStrip :label="t('insights.load.title')">
        <KestrelUiStat
          v-for="figure in figures"
          :key="figure.key"
          :label="t(`insights.load.${figure.key}`)"
          :value="figure.value"
          :hint="figure.hint"
          :warning="figure.warning"
        >
          <template #help>{{ t(`insights.load.${figure.key}Help`) }}</template>
        </KestrelUiStat>
      </KestrelUiStatStrip>
      <p v-if="series.mergedMs !== null" class="insights-load__merged">
        {{ t('insights.load.merged', { time: formatStretch(series.mergedMs, lang) }) }}
      </p>
      <KestrelInsightsLoadCurves
        v-if="view === 'curves'"
        :curves="curves"
        :from="series.from"
        :to="series.to"
        :gaps="series.gaps"
      >
        <template v-if="missing > 0" #gaps>
          <KestrelUiTrendKey kind="gap">{{
            t(range === 'hour' ? 'insights.load.gapKeyHour' : 'insights.load.gapKeyStart', { time: missingText })
          }}</KestrelUiTrendKey>
        </template>
      </KestrelInsightsLoadCurves>
      <KestrelInsightsLoadTable v-else :series="series" :format-at="formatAt" />
    </template>
  </KestrelUiPanel>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .insights-load__merged {
  margin: 0;
  padding: var(--k-space-8) var(--k-space-12) 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
</style>
