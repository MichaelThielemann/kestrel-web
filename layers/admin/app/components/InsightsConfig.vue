<script setup lang="ts">
import { computed, ref } from 'vue'
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { configCounts, configHasDefault, configRowMatches, configRows, configSetText, type ConfigFilter } from '#kestrel-admin/utils/insights-config'
import { isConfigRedacted, moduleRoute, sortedModules } from '#kestrel-admin/utils/insights-format'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ manifest: InsightsManifest }>()
const { t } = useT()
const route = useRoute()

const query = ref('')
const filter = ref<ConfigFilter>('all')
const showModulesWithoutConfig = ref(false)

const modules = computed(() => sortedModules(props.manifest))
const modulesWithoutConfig = computed(() => modules.value.filter((m) => m.config.variables.length === 0))
const moduleOptions = computed(() => [
  { value: '', label: t('insights.config.allModules') },
  ...modules.value.filter((m) => m.config.variables.length > 0).map((m) => ({ value: m.name, label: m.name })),
])

const module = ref(typeof route.query.module === 'string' && moduleOptions.value.some((o) => o.value === route.query.module) ? route.query.module : '')

const rows = computed(() => configRows(props.manifest))
const matching = computed(() => rows.value.filter((r) => configRowMatches(r, query.value, module.value)))
const counts = computed(() => configCounts(matching.value))
const visible = computed(() => (filter.value === 'all' ? matching.value : matching.value.filter((r) => r.category === filter.value)))

const filterOptions = computed(() => (['all', 'notOk', 'default', 'ok'] as const).map((value) => ({ value, label: t(`insights.config.filter.${value}`), count: counts.value[value] })))

function setFilter(value: unknown) {
  if (value === 'all' || value === 'notOk' || value === 'default' || value === 'ok') filter.value = value
}

const countKey = computed(() => (rows.value.length === 1 ? 'insights.configCount_one' : 'insights.configCount_other'))
</script>

<template>
  <section class="insights-config-tab">
    <div v-if="rows.length > 0" class="insights-config-tab__bar">
      <div class="insights-config-tab__segment">
        <KestrelUiButtonGroup :model-value="filter" :options="filterOptions" :aria-label="t('insights.config.statusFilter')" @update:model-value="setFilter" />
        <KestrelUiFieldHelp :name="t('insights.config.statusFilter')">{{ t('insights.config.statusFilterHelp') }}</KestrelUiFieldHelp>
      </div>
      <div class="insights-config-tab__filter">
        <KestrelUiTextInput v-model="query" :placeholder="t('insights.config.searchPlaceholder')" :aria-label="t('insights.configFilterLabel')" icon="search" slim />
      </div>
      <div class="insights-config-tab__module-filter">
        <span id="insights-config-module-label" class="insights-config-tab__module-label">{{ t('insights.config.module') }}</span>
        <KestrelUiSelect v-model="module" :options="moduleOptions" slim aria-labelledby="insights-config-module-label" />
      </div>
      <p class="insights-config-tab__count" role="status">{{ t(countKey, { shown: visible.length, total: rows.length }) }}</p>
    </div>

    <div class="u-scroll insights-config-tab__body">
      <KestrelUiTable v-if="visible.length > 0" class="insights-table insights-config-table" stack>
        <template #head>
          <th scope="col" class="insights-config-table__col-module">{{ t('insights.colModule') }}</th>
          <th scope="col" class="insights-config-table__col-key">{{ t('insights.config.colKey') }}</th>
          <th scope="col" class="insights-config-table__col-value">{{ t('insights.colDefault') }}</th>
          <th scope="col" class="insights-config-table__col-value">{{ t('insights.config.colSet') }}</th>
          <th scope="col" class="insights-config-table__col-status">{{ t('insights.colStatus') }}</th>
        </template>
        <template #body>
          <tr v-for="row in visible" :key="`${row.module}:${row.variable.path}`" :class="{ 'insights-config-table__row--danger': row.category === 'notOk' }">
            <td class="insights-config-table__module"><NuxtLink :to="moduleRoute(row.module)">{{ row.module }}</NuxtLink></td>
            <td class="insights-config-table__key">
              <div class="insights-config-table__key-line">
                <KestrelUiCode plain class="insights-config-table__path"><KestrelUiClipped :text="row.variable.path" /></KestrelUiCode>
                <KestrelUiBadge v-if="row.variable.required" variant="outline" tone="strong" class="insights-config-table__required">{{ t('insights.config.required') }}</KestrelUiBadge>
                <span class="insights-config-table__type">{{ row.variable.type }}</span>
              </div>
            </td>
            <td class="insights-config-table__value">
              <KestrelInsightsConfigValue v-if="configHasDefault(row.variable)" :variable="row.variable" :field="row.category === 'default' ? 'effective' : 'default'" clamp />
              <span v-else class="insights-config-table__none">{{ t('insights.config.noDefault') }}</span>
            </td>
            <td class="insights-config-table__value">
              <KestrelInsightsConfigValue v-if="(isConfigRedacted(row.variable) && row.variable.set && row.category !== 'default') || configSetText(row.variable) !== null" :variable="row.variable" clamp />
              <span v-else-if="row.variable.set" class="insights-config-table__none">—</span>
              <span v-else class="insights-config-table__none">{{ t('insights.config.notSet') }}</span>
            </td>
            <td class="insights-config-table__status"><KestrelInsightsConfigStatus :variable="row.variable" :category="row.category" /></td>
          </tr>
        </template>
      </KestrelUiTable>

      <KestrelUiEmptyState v-else-if="rows.length === 0" icon="sliders" :title="t('insights.config.noVariables')" :description="t('insights.config.noVariablesHint')" />
      <KestrelUiEmptyState v-else icon="sliders" :title="t('insights.noConfigVariables')" :description="t('insights.noConfigVariablesHint')" />

      <div v-if="modulesWithoutConfig.length > 0" class="insights-config-tab__rest">
        <KestrelUiButton
          variant="secondary"
          size="sm"
          :icon="showModulesWithoutConfig ? 'chevron-up' : 'chevron-down'"
          :aria-expanded="showModulesWithoutConfig"
          aria-controls="insights-config-without"
          @click="showModulesWithoutConfig = !showModulesWithoutConfig"
        >
          {{ t(modulesWithoutConfig.length === 1 ? 'insights.modulesWithoutConfig_one' : 'insights.modulesWithoutConfig_other', { count: modulesWithoutConfig.length }) }}
        </KestrelUiButton>
        <div v-show="showModulesWithoutConfig" id="insights-config-without" class="insights-config-tab__rest-list">
          <NuxtLink v-for="m in modulesWithoutConfig" :key="m.name" class="insights-config-tab__rest-link" :to="moduleRoute(m.name)">{{ m.name }}</NuxtLink>
        </div>
      </div>
    </div>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-config-tab {
    display: flex;
    flex-direction: column;
    min-height: 0;
    flex: 1 1 auto;
    overflow: hidden;

    &__bar {
      @include mixins.list-bar;
    }

    &__segment,
    &__module-filter {
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
      min-inline-size: 0;
    }

    &__filter {
      width: 18rem;
      max-width: 100%;
    }

    &__module-label {
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__count {
      margin-inline-start: auto;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-variant-numeric: tabular-nums;
    }

    &__body {
      display: flex;
      flex-direction: column;
    }

    &__rest {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--k-space-6);
      padding: var(--k-space-8) var(--k-space-10) 0;
    }

    &__rest-list {
      display: flex;
      flex-wrap: wrap;
      column-gap: var(--k-space-12);
      padding-block-end: var(--k-space-6);
    }

    &__rest-link {
      display: inline-flex;
      align-items: center;
      max-width: 100%;
      min-block-size: var(--k-h-target-min);
      overflow-wrap: anywhere;
    }
  }

  .insights-config-table {
    @media (min-width: 64rem) {
      table-layout: fixed;
    }

    &__col-module {
      width: 14%;
    }

    &__col-key {
      width: 28%;
    }

    &__col-value:nth-child(3) {
      width: 20%;
    }

    &__col-value:nth-child(4) {
      width: 22%;
    }

    &__col-status {
      width: 16%;
      min-width: 12rem;
    }

    &__module,
    &__status {
      white-space: nowrap;
    }

    &__module {
      overflow: hidden;
      text-overflow: ellipsis;
    }

    &__key-line {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: var(--k-space-4) var(--k-space-6);

      code {
        font-size: var(--k-text-md);
        line-height: var(--k-leading-md);
      }
    }

    &__path {
      display: inline-flex;
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 100%;
    }


    &__type {
      color: var(--k-text-muted);
      font-family: var(--k-font-mono);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__value {
      @media (min-width: 40.01rem) {
        max-width: 0;
      }
    }

    &__none {
      color: var(--k-text-secondary);
    }

    &__row--danger,
    &__row--danger:hover {
      background: var(--k-danger-tint);
    }
  }
}
</style>
