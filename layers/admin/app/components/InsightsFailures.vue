<script setup lang="ts">
import type { InsightsRecentFailure } from '#kestrel-admin/types/api'
import { readerFailure } from '../utils/reason-text'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ failures: readonly InsightsRecentFailure[] }>()

const { t } = useT()

</script>

<template>
  <div class="insights-live__section">
    <h2 class="insights-live__title">{{ t('insights.failuresTitle') }}</h2>
    <KestrelUiEmptyState v-if="failures.length === 0" icon="check" :title="t('insights.noFailures')" :description="t('insights.noFailuresHint')" />
    <KestrelUiTableScroll v-else :label="t('insights.failuresTitle')">
      <KestrelUiTable class="insights-table" stack>
        <template #head>
          <th scope="col">{{ t('insights.colWhen') }}</th>
          <th scope="col">{{ t('insights.colPipeline') }}</th>
          <th scope="col">{{ t('insights.colTrigger') }}</th>
          <th scope="col" class="insights-num">{{ t('insights.colStatus') }}</th>
          <th scope="col">{{ t('insights.colCode') }}</th>
          <th scope="col">{{ t('insights.colStep') }}</th>
          <th scope="col">{{ t('insights.colMessage') }}</th>
          <th scope="col">{{ t('insights.colRunId') }}</th>
        </template>
        <template #body>
          <tr v-for="f in failures" :key="f.runId">
            <td class="insights-nowrap"><KestrelUiRelativeTime :at="f.at" stacked /></td>
            <td><KestrelUiBadge variant="outline" wrap class="insights-chip">{{ f.pipeline }}</KestrelUiBadge></td>
            <td><KestrelUiBadge variant="outline" wrap class="insights-chip"><span class="insights-failures__kind">{{ f.trigger.kind }}</span> {{ f.trigger.name }}</KestrelUiBadge></td>
            <td class="insights-num">{{ f.status }}</td>
            <td class="insights-nowrap"><KestrelUiEmptyText as="span" :value="f.code" /></td>
            <td><KestrelUiBadge v-if="f.step" variant="outline" wrap class="insights-chip"><KestrelUiCode plain><KestrelInsightsName :name="f.step" /></KestrelUiCode></KestrelUiBadge><KestrelUiEmptyText v-else as="span" /></td>
            <td class="insights-failures__message"><KestrelUiFailureLines v-bind="readerFailure(t, f.message ?? null, f.reason, f.step)" /></td>
            <td class="insights-failures__run"><KestrelUiBadge variant="outline" wrap class="insights-chip"><KestrelUiCode plain>{{ f.runId }}</KestrelUiCode></KestrelUiBadge></td>
          </tr>
        </template>
      </KestrelUiTable>
    </KestrelUiTableScroll>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-failures__kind {
    color: var(--k-text-secondary);
  }

  .insights-failures__run {
    min-width: 9rem;
  }

  .insights-failures__message {
    min-width: 16rem;
    overflow-wrap: anywhere;
  }
}
</style>
