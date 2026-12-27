<script setup lang="ts">
import type { InsightsGroupStats } from '#kestrel-admin/types/api'
import { useT } from '#kestrel-admin/composables/useT'
import { formatMs } from '#kestrel-admin/utils/insights-format'
import { liveRowAttrs } from '#kestrel-admin/composables/useLiveRows'
import { LOAD_BOUNDS, liveRowKey } from '#kestrel-admin/utils/insights-load'

const props = defineProps<{ groups: readonly InsightsGroupStats[]; marked: string | null }>()
const emit = defineEmits<{ back: [] }>()

const { t, lang } = useT()

const rows = computed(() => [...props.groups].sort((a, b) => b.holdMaxMs - a.holdMaxMs))
const failedOf = ({ failed }: InsightsGroupStats): number => failed.begin + failed.commit + failed.rollback
</script>

<template>
  <KestrelUiPanel :title="t('insights.groups.title')" flush>
    <template #help>{{ t('insights.groups.help') }}</template>
    <KestrelUiEmptyState v-if="rows.length === 0" icon="activity" :title="t('insights.groups.empty')" />
    <KestrelUiTableScroll v-else :label="t('insights.groups.title')">
      <KestrelUiTable class="insights-table" stack>
        <template #head>
          <th scope="col">{{ t('insights.colPipeline') }}</th>
          <th scope="col" data-numeric>{{ t('insights.groups.colGroup') }}</th>
          <th scope="col" data-numeric>{{ t('insights.colRuns') }}</th>
          <th scope="col" data-numeric>{{ t('insights.groups.colRollbacks') }}</th>
          <th scope="col" class="ui-table__col--nowrap" data-numeric>{{ t('insights.colFailed') }}</th>
          <th scope="col" data-numeric>{{ t('insights.groups.colTimeouts') }}</th>
          <th scope="col" data-numeric>{{ t('insights.colP50') }}</th>
          <th scope="col" data-numeric>{{ t('insights.colP95') }}</th>
          <th scope="col" data-numeric>{{ t('insights.colMax') }}</th>
          <th scope="col" data-numeric>{{ t('insights.groups.colWait') }}</th>
        </template>
        <template #body>
          <tr v-for="g in rows" :key="`${g.pipeline}:${g.group}`" v-bind="liveRowAttrs(liveRowKey.group(g), marked)">
            <td class="ui-table__cell--code insights-groups__name">
              <KestrelInsightsRowName
                :name="g.pipeline"
                :marked="marked === liveRowKey.group(g)"
                @back="emit('back')"
              />
            </td>
            <td data-numeric>{{ g.group }}</td>
            <td data-numeric>{{ g.count }}</td>
            <td data-numeric>{{ g.rollbacks }}</td>
            <td data-numeric>{{ failedOf(g) }}</td>
            <td data-numeric>
              <KestrelUiBadge v-if="g.failed.timeout > 0" variant="warning">{{
                g.failed.timeout
              }}</KestrelUiBadge><template v-else>0</template>
            </td>
            <td data-numeric>{{ formatMs(g.holdP50Ms, lang) }}</td>
            <td data-numeric>{{ formatMs(g.holdP95Ms, lang) }}</td>
            <td data-numeric>
              <KestrelUiBadge v-if="g.holdMaxMs > LOAD_BOUNDS.holdMs" variant="warning">{{
                formatMs(g.holdMaxMs, lang)
              }}</KestrelUiBadge><template v-else>{{ formatMs(g.holdMaxMs, lang) }}</template>
            </td>
            <td data-numeric>{{ formatMs(g.waitMaxMs, lang) }}</td>
          </tr>
        </template>
      </KestrelUiTable>
    </KestrelUiTableScroll>
  </KestrelUiPanel>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  td.insights-groups__name {
    @media (min-width: 40.01rem) {
      min-inline-size: 13rem;
    }
  }
}
</style>
