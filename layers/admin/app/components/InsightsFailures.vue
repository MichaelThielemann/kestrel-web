<script setup lang="ts">
import type { InsightsRecentFailure } from '#kestrel-admin/types/api'
import { recentFailure } from '../utils/recent-failure'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ failures: readonly InsightsRecentFailure[] }>()

const { t } = useT()
</script>

<template>
  <KestrelUiPanel :title="t('insights.failuresTitle')" flush>
    <KestrelUiEmptyState
      v-if="failures.length === 0"
      icon="check"
      :title="t('insights.noFailures')"
      :description="t('insights.noFailuresHint')"
    />
    <KestrelUiTableScroll v-else :label="t('insights.failuresTitle')">
      <KestrelUiTable class="insights-table" stack>
        <template #head>
          <th scope="col">{{ t('insights.colWhen') }}</th>
          <th scope="col">{{ t('insights.colPipeline') }}</th>
          <th scope="col">{{ t('insights.colTrigger') }}</th>
          <th scope="col" data-numeric>{{ t('insights.colStatus') }}</th>
          <th scope="col">{{ t('insights.colCode') }}</th>
          <th scope="col">{{ t('insights.colStep') }}</th>
          <th scope="col">{{ t('insights.colMessage') }}</th>
          <th scope="col">{{ t('insights.colRunId') }}</th>
        </template>
        <template #body>
          <tr v-for="f in failures" :key="f.runId">
            <td class="insights-nowrap"><KestrelUiRelativeTime :at="f.at" /></td>
            <td class="ui-table__cell--code"><KestrelUiBreakableText :text="f.pipeline" /></td>
            <td class="ui-table__cell--code insights-nowrap">
              <span
                ><span class="insights-failures__kind">{{ f.trigger.kind }}</span> {{ f.trigger.name }}</span
              >
            </td>
            <td data-numeric>{{ f.status }}</td>
            <td class="ui-table__cell--code insights-nowrap"><KestrelUiEmptyText as="span" :value="f.code" /></td>
            <td class="ui-table__cell--code insights-nowrap">
              <KestrelInsightsName v-if="f.step" class="insights-failures__step" :name="f.step" /><KestrelUiEmptyText
                v-else
                as="span"
              />
            </td>
            <td class="insights-failures__message ui-table__col--message">
              <KestrelUiFailureLines v-bind="recentFailure(t, f)" />
            </td>
            <td class="insights-failures__run ui-table__cell--code ui-table__col--id">{{ f.runId }}</td>
          </tr>
        </template>
      </KestrelUiTable>
    </KestrelUiTableScroll>
  </KestrelUiPanel>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  @media (min-width: 40.01rem) {
    .insights-failures__step wbr {
      display: none;
    }
  }

  .insights-failures__kind {
    color: var(--k-text-secondary);
  }
}
</style>
