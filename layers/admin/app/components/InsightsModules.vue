<script setup lang="ts">
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { moduleConfigSummary, moduleRoute, sortedModules } from '#kestrel-admin/utils/insights-format'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'

const props = defineProps<{ manifest: InsightsManifest }>()
const { t, lang } = useT()

const filter = ref('')

const modules = computed(() => sortedModules(props.manifest))

const configSummaries = computed(() => new Map(modules.value.map((m) => [m.name, moduleConfigSummary(m)])))

const filtered = computed(() => {
  const q = filter.value.trim().toLowerCase()
  if (!q) return modules.value
  return modules.value.filter((m) =>
    m.name.toLowerCase().includes(q)
    || m.use.toLowerCase().includes(q)
    || m.provides.some((c) => c.toLowerCase().includes(q))
    || m.requires.some((c) => c.toLowerCase().includes(q)))
})
</script>

<template>
  <section class="insights-modules">
    <div class="insights-modules__bar">
      <KestrelUiTextInput v-model="filter" class="insights-modules__filter" :placeholder="t('insights.filterPlaceholder')" :aria-label="t('insights.filterLabel')" icon="search" slim />
      <p class="insights-modules__count" role="status">{{ t(`insights.moduleListCount_${pluralRule(lang, modules.length)}`, { shown: filtered.length, total: modules.length }) }}</p>
    </div>

    <KestrelUiTableScroll :label="t('insights.tabs.modules')">
      <KestrelUiTable class="insights-table" stack>
        <template #head>
          <th scope="col">{{ t('insights.colModule') }}</th>
          <th scope="col">{{ t('insights.colVersion') }}</th>
          <th scope="col">{{ t('insights.colProvides') }}</th>
          <th scope="col">{{ t('insights.colRequires') }}</th>
          <th scope="col">{{ t('insights.colOptional') }}</th>
          <th scope="col" class="insights-num">{{ t('insights.colSteps') }}</th>
          <th scope="col">{{ t('insights.colConfig') }}</th>
          <th scope="col">{{ t('insights.colEvent') }}</th>
        </template>
        <template #body>
          <tr v-for="m in filtered" :key="m.name">
            <td><NuxtLink :to="moduleRoute(m.name)">{{ m.name }}</NuxtLink></td>
            <td><KestrelUiEmptyText as="span" :value="m.version" /></td>
            <td class="insights-chip-cell">
              <div class="insights-chips">
                <KestrelInsightsContractChips kind="provides" :names="m.provides" />
              </div>
            </td>
            <td class="insights-chip-cell">
              <div class="insights-chips">
                <KestrelInsightsContractChips kind="requires" :names="m.requires" />
              </div>
            </td>
            <td class="insights-chip-cell">
              <div class="insights-chips">
                <KestrelInsightsContractChips kind="optional" :names="m.optional" />
              </div>
            </td>
            <td class="insights-num">{{ m.steps.length }}</td>
            <td>
              <span>{{ configSummaries.get(m.name)?.set }} / {{ configSummaries.get(m.name)?.total }}</span>
              <KestrelUiBadge v-if="configSummaries.get(m.name)?.missingRequired.length" variant="outline" tone="warning" wrap class="insights-badge">
                {{ t('insights.configMissing', { names: configSummaries.get(m.name)?.missingRequired.join(', ') }) }}
              </KestrelUiBadge>
            </td>
            <td>
              <KestrelUiBadge v-if="m.eventHook" variant="outline" tone="accent" class="insights-badge">{{ t('insights.eventHookBadge') }}</KestrelUiBadge>
            </td>
          </tr>
          <tr v-if="filtered.length === 0">
            <KestrelUiEmptyText as="td" colspan="8" class="insights-modules__empty">{{ t('insights.noModules') }}</KestrelUiEmptyText>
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
  .insights-modules {
    display: flex;
    flex-direction: column;
    min-height: 0;
    flex: 1 1 auto;
    overflow: hidden;

    &__bar {
      @include mixins.list-bar;
    }

    &__count {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__filter {
      max-width: 20rem;
    }

    &__empty {
      text-align: center;
      padding: var(--k-space-10);
    }
  }
}
</style>
