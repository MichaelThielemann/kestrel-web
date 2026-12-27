<script setup lang="ts">
import { pipelinesUsingModule, stepsOfModule, triggersOf } from '#kestrel-admin/utils/insights-format'
import { stepSegments } from '#kestrel-admin/utils/insights-graph'
import type { InsightsPipelineStep } from '#kestrel-admin/types/api'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useInsights } from '#kestrel-admin/composables/useInsights'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'
import { useOpenedDirectly } from '#kestrel-admin/composables/useOpenedDirectly'
import { useAdminTitle } from '#kestrel-admin/composables/useAdminTitle'
import { useT } from '#kestrel-admin/composables/useT'

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })

const route = useRoute()
const { t } = useT()
const capabilities = useCapabilities()
const hasManifestCapability = computed(() => capabilities.has('insightsManifest'))
const { manifest, moduleByName, availability, error, loadManifest } = useInsights()

const openedDirectly = useOpenedDirectly()
const loaded = hasManifestCapability.value ? loadManifest() : null
if (!openedDirectly) await loaded

const name = computed(() => [route.params.name].flat().join('/'))
const module = computed(() => moduleByName.value.get(name.value) ?? null)
const contracts = computed(() =>
  (
    [
      ['provides', 'insights.colProvides', module.value?.provides ?? []],
      ['requires', 'insights.colRequires', module.value?.requires ?? []],
      ['optional', 'insights.colOptional', module.value?.optional ?? []],
    ] as const
  ).filter(([, , names]) => names.length > 0),
)
const loading = computed(() => hasManifestCapability.value && !manifest.value && availability.value === 'unknown')
const steps = computed(() => (manifest.value ? stepsOfModule(manifest.value, name.value) : []))
const pipelines = computed(() => (manifest.value ? pipelinesUsingModule(manifest.value, name.value) : []))
useAdminTitle(() =>
  hasManifestCapability.value && (module.value || loading.value)
    ? `${name.value} · ${t('insights.title')}`
    : t('insights.title'),
)
const showModules = ref(false)
const title = ref<{ element: HTMLElement | null } | null>(null)
const { reloading, recovered, reload } = useLoadRetry(
  () => loadManifest(true),
  () => availability.value === 'error',
  computed(() => ({ focusTitle: () => title.value?.element?.focus() })),
)
const hasAtomicGroup = computed(() =>
  pipelines.value.some((p) => stepSegments(p.steps).some((segment) => segment.kind === 'group')),
)

function segmentsOf(steps: InsightsPipelineStep[]) {
  return stepSegments(steps)
}
</script>

<template>
  <section class="insights-module">
    <KestrelAdminBar>
      <template #title>
        <KestrelRecordTitle
          ref="title"
          focusable
          :heading="hasManifestCapability ? (module?.name ?? name) : t('insights.title')"
          :generic="hasManifestCapability && !module && !loading"
          :list-path="hasManifestCapability ? '/admin/insights?tab=modules' : '/admin'"
          :plural="hasManifestCapability ? t('insights.title') : t('nav.dashboard')"
        />
      </template>
      <template v-if="module && hasManifestCapability" #context>
        <KestrelUiDotList>
          <span>{{ module.use }}</span>
          <span>{{
            module.version ? t('insights.moduleVersion') + ' ' + module.version : t('insights.moduleNoVersion')
          }}</span>
          <span class="insights-module__fact">{{ t('insights.moduleCoreVersion') }} {{ manifest?.core.version }}</span>
        </KestrelUiDotList>
      </template>
    </KestrelAdminBar>

    <div class="insights-module__body">
      <KestrelUiLiveStatus :message="recovered" />
      <KestrelBlockedView
        v-if="!hasManifestCapability"
        class="insights-module__missing"
        :title="t('capability.unavailable')"
      />
      <KestrelUiLoadingText v-else-if="loading" class="insights-module__loading">{{
        t('common.loading')
      }}</KestrelUiLoadingText>
      <KestrelUiAlert v-else-if="availability === 'notFound'" variant="info">{{
        t('insights.notAvailable')
      }}</KestrelUiAlert>
      <KestrelBlockedView v-else-if="availability === 'forbidden'" :title="t('insights.forbidden')" />
      <KestrelUiAlert v-else-if="availability === 'error'" variant="error">
        <KestrelUiMessageLines :text="error" />
        <template #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="reloading"
            @click="reload"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>

      <KestrelUiEmptyState
        v-else-if="!module"
        icon="search"
        :title="t('insights.moduleNotFoundTitle')"
        :description="t('insights.moduleNotFoundDescription', { name })"
      />

      <template v-else>
        <header
          v-if="
            module.provides.length ||
            module.requires.length ||
            module.optional.length ||
            module.eventHook ||
            module.atomicScope
          "
          class="insights-module__head"
        >
          <KestrelUiFactList v-if="contracts.length" labels="secondary">
            <template v-for="[kind, column, names] in contracts" :key="kind">
              <dt>{{ t(column) }}</dt>
              <dd>
                <div class="insights-chips"><KestrelInsightsContractChips :kind="kind" :names="names" /></div>
              </dd>
            </template>
          </KestrelUiFactList>
          <KestrelUiBadge v-if="module.eventHook" variant="outline" tone="accent" class="insights-badge">{{
            t('insights.eventHookBadge')
          }}</KestrelUiBadge>
          <KestrelUiBadge v-if="module.atomicScope" variant="outline" tone="accent" class="insights-badge">{{
            t('insights.atomicScopeBadge')
          }}</KestrelUiBadge>
        </header>

        <KestrelUiPanel :title="t('insights.tabs.config')" :flush="module.config.variables.length > 0">
          <KestrelInsightsConfigVariables :variables="module.config.variables" />
        </KestrelUiPanel>

        <KestrelUiPanel :title="t('insights.stepsTitle')">
          <KestrelInsightsStepList :steps="steps" />
        </KestrelUiPanel>

        <KestrelUiPanel :title="t('insights.pipelinesUsingModule')" :flush="pipelines.length > 0">
          <div v-if="pipelines.length" class="insights-module__bar">
            <KestrelInsightsAtomicLegend v-if="hasAtomicGroup" />
            <KestrelUiSwitch v-model="showModules" class="insights-module__switch" :label="t('insights.showModules')" />
          </div>
          <KestrelUiEmptyState v-if="pipelines.length === 0" icon="graph" :title="t('insights.noPipelines')" />
          <KestrelUiTableScroll v-else :label="t('insights.pipelinesUsingModule')">
            <KestrelUiTable class="insights-table" stack>
              <template #head>
                <th scope="col" class="insights-module__pipeline-col">{{ t('insights.colPipeline') }}</th>
                <th scope="col">{{ t('insights.colSteps') }}</th>
                <th scope="col">{{ t('insights.colTriggers') }}</th>
              </template>
              <template #body>
                <tr v-for="p in pipelines" :key="p.name">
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
                          :highlight="segment.step.module === module.name"
                          :show-module="showModules"
                        />
                        <span
                          v-else
                          class="insights-chip-group"
                          role="group"
                          :aria-label="t('insights.pipelines.atomic')"
                        >
                          <KestrelInsightsStepChip
                            v-for="s in segment.steps"
                            :key="s.spec"
                            :spec="s.spec"
                            :module="s.module"
                            :highlight="s.module === module.name"
                            :show-module="showModules"
                          />
                        </span>
                      </template>
                    </div>
                  </td>
                  <td class="insights-chip-cell">
                    <div v-if="triggersOf(manifest!, p.name).length" class="insights-chips">
                      <KestrelUiBadge
                        v-for="tr in triggersOf(manifest!, p.name)"
                        :key="`${tr.kind}:${tr.label}`"
                        variant="outline"
                        wrap
                        class="insights-chip"
                        ><KestrelUiBreakableText :text="tr.label"
                      /></KestrelUiBadge>
                    </div>
                    <KestrelUiEmptyText v-else as="span" />
                  </td>
                </tr>
              </template>
            </KestrelUiTable>
          </KestrelUiTableScroll>
        </KestrelUiPanel>
      </template>
    </div>
  </section>
</template>

<style lang="scss">
@use '../../../../assets/scss/mixins';
@use '../../../../assets/scss/scope' as *;

#{$root} {
  .insights-module {
    @include mixins.page-frame;

    &__body {
      @include mixins.page-body;
      gap: 0;
      padding: 0;
      background: var(--k-bg-surface);
      --ui-table-sticky-top: 0px;

      > :is(.ui-alert, .ui-empty) {
        margin: var(--k-space-8);
      }
    }

    &__head {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
      padding: var(--k-space-8) var(--k-space-12);
      border-block-end: var(--k-line) solid var(--k-border);

      > .insights-badge {
        align-self: flex-start;
        margin-inline-start: 0;
      }
    }

    &__fact {
      white-space: nowrap;
    }

    &__bar {
      @include mixins.list-bar;
      padding-inline: var(--k-space-12);
    }

    &__switch {
      margin-inline-start: auto;
    }

    &__pipeline-col {
      @media (min-width: 64rem) {
        min-width: 12rem;
      }
    }

    &__loading {
      padding: var(--k-space-12);
    }
  }
}
</style>
