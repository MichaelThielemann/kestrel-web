<script setup lang="ts">
import { pipelinesUsingModule, stepsOfModule, triggersOf } from '#kestrel-admin/utils/insights-format'
import { stepSegments } from '#kestrel-admin/utils/insights-graph'
import type { InsightsPipelineStep } from '#kestrel-admin/types/api'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useInsights } from '#kestrel-admin/composables/useInsights'
import { useT } from '#kestrel-admin/composables/useT'

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })

const route = useRoute()
const { t } = useT()
const capabilities = useCapabilities()
const hasManifestCapability = computed(() => capabilities.has('insightsManifest'))
const { manifest, moduleByName, availability, error, loadManifest } = useInsights()

if (hasManifestCapability.value) await loadManifest()

const name = computed(() => [route.params.name].flat().join('/'))
const module = computed(() => moduleByName.value.get(name.value) ?? null)
const steps = computed(() => (manifest.value ? stepsOfModule(manifest.value, name.value) : []))
const pipelines = computed(() => (manifest.value ? pipelinesUsingModule(manifest.value, name.value) : []))

function segmentsOf(steps: InsightsPipelineStep[]) {
  return stepSegments(steps)
}
</script>

<template>
  <section class="insights-module">
    <NuxtLink :to="hasManifestCapability ? '/admin/insights' : '/admin'" class="insights-module__back">
      <KestrelUiIcon name="arrow-left" size="1rem" />
      {{ hasManifestCapability ? t('insights.back') : t('nav.dashboard') }}
    </NuxtLink>

    <template v-if="!hasManifestCapability">
      <h1 class="insights-module__title">{{ t('insights.title') }}</h1>
      <p class="insights-module__missing">{{ t('capability.unavailable') }}</p>
    </template>
    <KestrelUiAlert v-else-if="availability === 'notFound'" variant="info">{{ t('insights.notAvailable') }}</KestrelUiAlert>
    <KestrelUiAlert v-else-if="availability === 'forbidden'" variant="warning">{{ t('insights.forbidden') }}</KestrelUiAlert>
    <KestrelUiAlert v-else-if="availability === 'error'" variant="error">{{ error }}</KestrelUiAlert>

    <KestrelUiEmptyState
      v-else-if="!module"
      icon="search"
      :title="t('insights.moduleNotFoundTitle')"
      :description="t('insights.moduleNotFoundDescription', { name })"
    />

    <template v-else>
      <header class="insights-module__head">
        <h1 class="insights-module__title">{{ module.name }}</h1>
        <p class="insights-module__meta">
          {{ module.use }} · {{ module.version ? t('insights.moduleVersion') + ' ' + module.version : t('insights.moduleNoVersion') }}
          · {{ t('insights.moduleCoreVersion') }} {{ manifest?.core.version }}
        </p>
        <div v-if="module.provides.length" class="insights-module__chip-group">
          <span class="insights-module__chip-group-label">{{ t('insights.colProvides') }}</span>
          <span v-for="c in module.provides" :key="c" class="insights-chip insights-chip--provides" :title="c">{{ c }}</span>
        </div>
        <div v-if="module.requires.length" class="insights-module__chip-group">
          <span class="insights-module__chip-group-label">{{ t('insights.colRequires') }}</span>
          <span v-for="c in module.requires" :key="c" class="insights-chip insights-chip--requires" :title="c">{{ c }}</span>
        </div>
        <div v-if="module.optional.length" class="insights-module__chip-group">
          <span class="insights-module__chip-group-label">{{ t('insights.colOptional') }}</span>
          <span v-for="c in module.optional" :key="c" class="insights-chip insights-chip--optional" :title="`${c} ${t('insights.optionalSuffix')}`">{{ c }}</span>
        </div>
        <span v-if="module.eventHook" class="insights-badge insights-badge--info">{{ t('insights.eventHookBadge') }}</span>
        <span v-if="module.atomicScope" class="insights-badge insights-badge--info">{{ t('insights.atomicScopeBadge') }}</span>
      </header>

      <KestrelInsightsConfigVariables :variables="module.config.variables" />

      <section class="insights-module__section">
        <h2 class="insights-module__section-title">{{ t('insights.stepsTitle') }}</h2>
        <KestrelInsightsStepList :steps="steps" />
      </section>

      <section class="insights-module__section">
        <h2 class="insights-module__section-title">{{ t('insights.pipelinesUsingModule') }}</h2>
        <p v-if="pipelines.length === 0" class="insights-module__muted">{{ t('insights.noPipelines') }}</p>
        <div v-else class="u-scroll">
          <KestrelUiTable class="insights-table">
            <template #head>
              <th scope="col">{{ t('insights.colPipeline') }}</th>
              <th scope="col">{{ t('insights.colSteps') }}</th>
              <th scope="col">{{ t('insights.colTriggers') }}</th>
            </template>
            <template #body>
              <tr v-for="p in pipelines" :key="p.name">
                <td>{{ p.name }}</td>
                <td class="insights-chip-cell">
                  <div class="insights-chips">
                    <template v-for="segment in segmentsOf(p.steps)" :key="segment.kind === 'group' ? `group-${segment.steps[0]!.spec}` : segment.step.spec">
                      <span
                        v-if="segment.kind === 'step'"
                        class="insights-chip"
                        :class="{ 'insights-chip--highlight': segment.step.module === module.name }"
                        :title="segment.step.module"
                      >{{ segment.step.spec }}</span>
                      <span v-else class="insights-chip-group" role="group" :aria-label="t('insights.pipelines.atomic')" :title="t('insights.pipelines.atomic')">
                        <span
                          v-for="s in segment.steps"
                          :key="s.spec"
                          class="insights-chip"
                          :class="{ 'insights-chip--highlight': s.module === module.name }"
                          :title="s.module"
                        >{{ s.spec }}</span>
                      </span>
                    </template>
                  </div>
                </td>
                <td class="insights-chip-cell">
                  <div class="insights-chips">
                    <span v-for="tr in triggersOf(manifest!, p.name)" :key="`${tr.kind}:${tr.label}`" class="insights-chip" :title="tr.label">{{ tr.label }}</span>
                  </div>
                </td>
              </tr>
            </template>
          </KestrelUiTable>
        </div>
      </section>
    </template>
  </section>
</template>

<style lang="scss">
@use '../../../../assets/scss/mixins';
@use '../../../../assets/scss/scope' as *;

#{$root} {
  .insights-module {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);
    overflow-y: auto;
    @include mixins.focus-room;
    min-height: 0;

    &__back {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-4);
      align-self: flex-start;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);

      &:hover {
        color: var(--k-text);
      }
      &:focus-visible {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: var(--k-focus-offset);
      }
    }

    &__head {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);

      > .insights-badge {
        align-self: flex-start;
        margin-inline-start: 0;
      }
    }

    &__title {
      font-size: var(--k-text-xl);
      line-height: var(--k-leading-xl);
      font-weight: var(--k-weight-bold);
    }

    &__meta {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__chip-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-4);
    }

    &__chip-group-label {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      margin-inline-end: var(--k-space-4);
    }

    &__section-title {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      margin: 0 0 var(--k-space-6);
    }

    &__missing {
      color: var(--k-text-secondary);
    }

    &__muted {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
  }

  .insights-chip--highlight {
    border-color: var(--k-accent);
    color: var(--k-accent);
  }
}
</style>
