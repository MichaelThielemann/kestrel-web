<script setup lang="ts">
import type { InsightsManifest, InsightsPipelineStep } from '#kestrel-admin/types/api'
import { formatMs, pipelineStatsByName, triggersOf } from '#kestrel-admin/utils/insights-format'
import { stepSegments } from '#kestrel-admin/utils/insights-graph'
import type { StepSegment } from '#kestrel-admin/utils/insights-graph'
import { useInsights } from '#kestrel-admin/composables/useInsights'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const props = defineProps<{ manifest: InsightsManifest }>()
const { t, lang } = useT()
const { stats, loadStats } = useInsights()

onMounted(() => { void loadStats() })

const filter = ref('')

const statsByName = computed(() => pipelineStatsByName(stats.value))

const filtered = computed(() => {
  const q = filter.value.trim().toLowerCase()
  if (!q) return props.manifest.pipelines
  return props.manifest.pipelines.filter((p) => p.name.toLowerCase().includes(q))
})

function segmentsOf(steps: InsightsPipelineStep[]): StepSegment[] {
  return stepSegments(steps)
}

const hasAtomicGroup = computed(() => props.manifest.pipelines.some((p) => stepSegments(p.steps).some((segment) => segment.kind === 'group')))
</script>

<template>
  <section class="insights-pipelines">
    <div class="insights-pipelines__bar">
      <KestrelUiTextInput v-model="filter" class="insights-pipelines__filter" :placeholder="t('insights.filterPlaceholder')" :aria-label="t('insights.filterLabel')" icon="search" slim />
      <p class="insights-pipelines__count" role="status">{{ t(`insights.pipelineListCount_${pluralRule(lang, manifest.pipelines.length)}`, { shown: filtered.length, total: manifest.pipelines.length }) }}</p>
      <p v-if="hasAtomicGroup" class="insights-pipelines__legend"><span class="insights-chip-group insights-pipelines__swatch" aria-hidden="true" />{{ t('insights.pipelines.atomicLegend') }}</p>
    </div>

    <KestrelUiTableScroll :label="t('insights.tabs.pipelines')">
      <KestrelUiTable class="insights-table insights-pipelines__table" stack>
        <template #head>
          <th scope="col" class="insights-pipelines__name">{{ t('insights.colPipeline') }}</th>
          <th scope="col">{{ t('insights.colSteps') }}</th>
          <th scope="col" class="insights-pipelines__triggers">{{ t('insights.colTriggers') }}</th>
          <th scope="col" class="insights-num">{{ t('insights.colRuns') }}</th>
          <th scope="col" class="insights-num">{{ t('insights.colFailed') }}</th>
          <th scope="col" class="insights-num">{{ t('insights.colP95') }}</th>
        </template>
        <template #body>
          <tr v-for="p in filtered" :key="p.name">
            <td><KestrelInsightsName :name="p.name" /></td>
            <td class="insights-chip-cell">
              <div class="insights-chips">
                <template v-for="segment in segmentsOf(p.steps)" :key="segment.kind === 'group' ? `group-${segment.steps[0]!.spec}` : segment.step.spec">
                  <span v-if="segment.kind === 'step'" class="insights-chip" :title="segment.step.module"><KestrelInsightsName :name="segment.step.spec" /></span>
                  <span v-else class="insights-chip-group" role="group" :aria-label="t('insights.pipelines.atomic')" :title="t('insights.pipelines.atomic')">
                    <span v-for="s in segment.steps" :key="s.spec" class="insights-chip" :title="s.module"><KestrelInsightsName :name="s.spec" /></span>
                  </span>
                </template>
              </div>
            </td>
            <td class="insights-chip-cell">
              <div class="insights-chips">
                <span v-for="tr in triggersOf(manifest, p.name)" :key="`${tr.kind}:${tr.label}`" class="insights-chip" :title="tr.label"><KestrelInsightsName :name="tr.label" /></span>
              </div>
            </td>
            <td class="insights-num">{{ statsByName.get(p.name)?.count ?? '—' }}</td>
            <td class="insights-num">{{ statsByName.get(p.name)?.failed ?? '—' }}</td>
            <td class="insights-num">{{ statsByName.has(p.name) ? formatMs(statsByName.get(p.name)!.p95Ms, lang) : '—' }}</td>
          </tr>
          <tr v-if="filtered.length === 0">
            <td colspan="6" class="insights-pipelines__empty">{{ t('insights.noPipelinesMatch') }}</td>
          </tr>
        </template>
      </KestrelUiTable>
    </KestrelUiTableScroll>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-pipelines {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-8);
    min-height: 0;
    flex: 1 1 auto;
    overflow: hidden;

    &__bar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--k-space-8);
    }

    &__count {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__filter {
      max-width: 20rem;
    }

    &__legend {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-6);
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__swatch {
      flex: none;
      inline-size: var(--k-space-20);
      block-size: var(--k-space-12);
      padding: 0;
    }

    &__name {
      @media (min-width: 64rem) {
        min-width: 12rem;
      }
    }

    &__triggers {
      @media (min-width: 64rem) {
        min-width: 14rem;
      }
    }

    &__empty {
      text-align: center;
      color: var(--k-text-secondary);
      padding: var(--k-space-10);
    }
  }
}
</style>
