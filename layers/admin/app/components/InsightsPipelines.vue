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

onMounted(() => {
  void loadStats()
})

const filter = ref('')
const showModules = ref(false)

const statsByName = computed(() => pipelineStatsByName(stats.value))

const filtered = computed(() => {
  const q = filter.value.trim().toLowerCase()
  if (!q) return props.manifest.pipelines
  return props.manifest.pipelines.filter((p) => p.name.toLowerCase().includes(q))
})

function segmentsOf(steps: InsightsPipelineStep[]): StepSegment[] {
  return stepSegments(steps)
}

const hasAtomicGroup = computed(() =>
  props.manifest.pipelines.some((p) => stepSegments(p.steps).some((segment) => segment.kind === 'group')),
)
</script>

<template>
  <section class="insights-pipelines">
    <KestrelInsightsListBar
      v-model="filter"
      :label="t('insights.filterLabel')"
      :placeholder="t('insights.pipelinesSearchPlaceholder')"
      :count="
        t(`insights.pipelineListCount_${pluralRule(lang, manifest.pipelines.length)}`, {
          shown: filtered.length,
          total: manifest.pipelines.length,
        })
      "
    >
      <KestrelUiSwitch v-model="showModules" :label="t('insights.showModules')" />
      <KestrelInsightsAtomicLegend v-if="hasAtomicGroup" />
    </KestrelInsightsListBar>

    <KestrelUiEmptyState v-if="filtered.length === 0" icon="search" :title="t('insights.noPipelinesMatch')" />
    <KestrelUiTableScroll v-else :label="t('insights.tabs.pipelines')">
      <KestrelUiTable class="insights-table insights-pipelines__table" stack>
        <template #head>
          <th scope="col" class="insights-pipelines__name">{{ t('insights.colPipeline') }}</th>
          <th scope="col">{{ t('insights.colSteps') }}</th>
          <th scope="col" class="insights-pipelines__triggers">{{ t('insights.colTriggers') }}</th>
          <th scope="col" data-numeric>{{ t('insights.colRuns') }}</th>
          <th scope="col" class="ui-table__col--nowrap" data-numeric>{{ t('insights.colFailed') }}</th>
          <th scope="col" data-numeric>{{ t('insights.colP95') }}</th>
        </template>
        <template #body>
          <tr v-for="p in filtered" :key="p.name">
            <td class="ui-table__cell--code"><KestrelInsightsName :name="p.name" /></td>
            <td class="insights-chip-cell">
              <div class="insights-chips">
                <template
                  v-for="segment in segmentsOf(p.steps)"
                  :key="segment.kind === 'group' ? `group-${segment.steps[0]!.spec}` : segment.step.spec"
                >
                  <KestrelInsightsStepChip
                    v-if="segment.kind === 'step'"
                    :spec="segment.step.spec"
                    :module="segment.step.module"
                    :show-module="showModules"
                  />
                  <span v-else class="insights-chip-group" role="group" :aria-label="t('insights.pipelines.atomic')">
                    <KestrelInsightsStepChip
                      v-for="s in segment.steps"
                      :key="s.spec"
                      :spec="s.spec"
                      :module="s.module"
                      :show-module="showModules"
                    />
                  </span>
                </template>
              </div>
            </td>
            <td class="insights-chip-cell">
              <div v-if="triggersOf(manifest, p.name).length" class="insights-chips">
                <KestrelUiBadge
                  v-for="tr in triggersOf(manifest, p.name)"
                  :key="`${tr.kind}:${tr.label}`"
                  variant="outline"
                  wrap
                  class="insights-chip"
                  ><KestrelInsightsName :name="tr.label"
                /></KestrelUiBadge>
              </div>
              <KestrelUiEmptyText v-else as="span" />
            </td>
            <td data-numeric><KestrelUiEmptyText as="span" :value="statsByName.get(p.name)?.count" /></td>
            <td data-numeric><KestrelUiEmptyText as="span" :value="statsByName.get(p.name)?.failed" /></td>
            <td data-numeric>
              <KestrelUiEmptyText
                as="span"
                :value="statsByName.has(p.name) ? formatMs(statsByName.get(p.name)!.p95Ms, lang) : null"
              />
            </td>
          </tr>
        </template>
      </KestrelUiTable>
    </KestrelUiTableScroll>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-pipelines {
    display: flex;
    flex-direction: column;
    min-height: 0;
    flex: 1 1 auto;
    overflow: hidden;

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

    > .ui-empty {
      @include mixins.empty-inset;
    }
  }
}
</style>
