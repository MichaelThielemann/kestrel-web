<script setup lang="ts">
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ manifest: InsightsManifest }>()
const { t } = useT()
</script>

<template>
  <section class="insights-triggers">
    <KestrelUiPanel :title="t('insights.httpTriggers')" flush>
      <KestrelUiEmptyState
        v-if="manifest.triggers.http.length === 0"
        icon="activity"
        :title="t('insights.noHttpTriggers')"
      />
      <KestrelUiTableScroll v-else :label="t('insights.httpTriggers')">
        <KestrelUiTable class="insights-table" stack>
          <template #head>
            <th scope="col">{{ t('insights.colMethod') }}</th>
            <th scope="col" class="insights-nowrap">{{ t('insights.colPath') }}</th>
            <th scope="col">{{ t('insights.colPipeline') }}</th>
          </template>
          <template #body>
            <tr v-for="tr in manifest.triggers.http" :key="`${tr.method}:${tr.path}`">
              <td>
                <KestrelUiBadge variant="outline" tone="accent" class="insights-badge">{{ tr.method }}</KestrelUiBadge>
              </td>
              <td class="insights-nowrap">
                <KestrelUiCode plain><KestrelUiBreakableText :text="tr.path" /></KestrelUiCode>
              </td>
              <td class="ui-table__cell--code"><KestrelUiBreakableText :text="tr.pipeline" /></td>
            </tr>
          </template>
        </KestrelUiTable>
      </KestrelUiTableScroll>
    </KestrelUiPanel>

    <KestrelUiPanel :title="t('insights.eventTriggers')" flush>
      <KestrelUiEmptyState
        v-if="manifest.triggers.events.length === 0"
        icon="activity"
        :title="t('insights.noEventTriggers')"
      />
      <KestrelUiTableScroll v-else :label="t('insights.eventTriggers')">
        <KestrelUiTable class="insights-table" stack>
          <template #head>
            <th scope="col">{{ t('insights.colEvent') }}</th>
            <th scope="col">{{ t('insights.colPipeline') }}</th>
          </template>
          <template #body>
            <tr v-for="tr in manifest.triggers.events" :key="`${tr.event}:${tr.pipeline}`">
              <td class="ui-table__cell--code"><KestrelUiBreakableText :text="tr.event" /></td>
              <td class="ui-table__cell--code"><KestrelUiBreakableText :text="tr.pipeline" /></td>
            </tr>
          </template>
        </KestrelUiTable>
      </KestrelUiTableScroll>
    </KestrelUiPanel>

    <KestrelUiPanel :title="t('insights.cronTriggers')" flush>
      <template v-if="manifest.triggers.crons[0]" #status>
        <KestrelUiNoteLine tone="info" icon="clock" as="span" size="sm">{{
          manifest.triggers.crons[0].timezone
            ? t('insights.cronZone', { zone: manifest.triggers.crons[0].timezone })
            : t('insights.cronServerZone')
        }}</KestrelUiNoteLine>
      </template>
      <KestrelUiEmptyState
        v-if="manifest.triggers.crons.length === 0"
        icon="activity"
        :title="t('insights.noCronTriggers')"
      />
      <KestrelUiTableScroll v-else :label="t('insights.cronTriggers')">
        <KestrelUiTable class="insights-table" stack>
          <template #head>
            <th scope="col" class="insights-nowrap">{{ t('insights.colExpression') }}</th>
            <th scope="col">{{ t('insights.colPipeline') }}</th>
          </template>
          <template #body>
            <tr v-for="tr in manifest.triggers.crons" :key="`${tr.expression}:${tr.pipeline}`">
              <td class="insights-nowrap">
                <KestrelUiCode plain>{{ tr.expression }}</KestrelUiCode>
              </td>
              <td class="ui-table__cell--code"><KestrelUiBreakableText :text="tr.pipeline" /></td>
            </tr>
          </template>
        </KestrelUiTable>
      </KestrelUiTableScroll>
    </KestrelUiPanel>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-triggers {
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    min-height: 0;
  }
}
</style>
