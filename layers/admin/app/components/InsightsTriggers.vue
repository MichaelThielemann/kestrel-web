<script setup lang="ts">
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ manifest: InsightsManifest }>()
const { t } = useT()
</script>

<template>
  <section class="insights-triggers">
    <div class="insights-triggers__section">
      <h2 class="insights-triggers__title">{{ t('insights.httpTriggers') }}</h2>
      <KestrelUiTable class="insights-table" stack>
        <template #head>
          <th scope="col">{{ t('insights.colMethod') }}</th>
          <th scope="col" class="insights-nowrap">{{ t('insights.colPath') }}</th>
          <th scope="col">{{ t('insights.colPipeline') }}</th>
        </template>
        <template #body>
          <tr v-for="tr in manifest.triggers.http" :key="`${tr.method}:${tr.path}`">
            <td><KestrelUiBadge variant="outline" tone="accent" class="insights-badge">{{ tr.method }}</KestrelUiBadge></td>
            <td class="insights-nowrap"><KestrelUiCode plain>{{ tr.path }}</KestrelUiCode></td>
            <td>{{ tr.pipeline }}</td>
          </tr>
          <tr v-if="manifest.triggers.http.length === 0">
            <KestrelUiEmptyText as="td" colspan="3" class="insights-triggers__empty">{{ t('insights.noHttpTriggers') }}</KestrelUiEmptyText>
          </tr>
        </template>
      </KestrelUiTable>
    </div>

    <div class="insights-triggers__section">
      <h2 class="insights-triggers__title">{{ t('insights.eventTriggers') }}</h2>
      <KestrelUiTable class="insights-table" stack>
        <template #head>
          <th scope="col">{{ t('insights.colEvent') }}</th>
          <th scope="col">{{ t('insights.colPipeline') }}</th>
        </template>
        <template #body>
          <tr v-for="tr in manifest.triggers.events" :key="`${tr.event}:${tr.pipeline}`">
            <td>{{ tr.event }}</td>
            <td>{{ tr.pipeline }}</td>
          </tr>
          <tr v-if="manifest.triggers.events.length === 0">
            <KestrelUiEmptyText as="td" colspan="2" class="insights-triggers__empty">{{ t('insights.noEventTriggers') }}</KestrelUiEmptyText>
          </tr>
        </template>
      </KestrelUiTable>
    </div>

    <div class="insights-triggers__section">
      <h2 class="insights-triggers__title">{{ t('insights.cronTriggers') }}</h2>
      <KestrelUiTable class="insights-table" stack>
        <template #head>
          <th scope="col" class="insights-nowrap">{{ t('insights.colExpression') }}</th>
          <th scope="col">{{ t('insights.colPipeline') }}</th>
        </template>
        <template #body>
          <tr v-for="tr in manifest.triggers.crons" :key="`${tr.expression}:${tr.pipeline}`">
            <td class="insights-nowrap"><KestrelUiCode plain>{{ tr.expression }}</KestrelUiCode></td>
            <td>{{ tr.pipeline }}</td>
          </tr>
          <tr v-if="manifest.triggers.crons.length === 0">
            <KestrelUiEmptyText as="td" colspan="2" class="insights-triggers__empty">{{ t('insights.noCronTriggers') }}</KestrelUiEmptyText>
          </tr>
        </template>
      </KestrelUiTable>
    </div>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-triggers {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);
    overflow-y: auto;
    min-height: 0;

    &__title {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      margin: 0;
      padding: var(--k-space-8) var(--k-space-10) var(--k-space-6);
    }

    &__empty {
      text-align: center;
      padding: var(--k-space-8);
    }
  }
}
</style>
