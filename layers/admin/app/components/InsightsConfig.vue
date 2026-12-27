<script setup lang="ts">
import { computed, ref } from 'vue'
import type { InsightsManifest } from '#kestrel-admin/types/api'
import { configCounts, configRowMatches, configRows, type ConfigFilter } from '#kestrel-admin/utils/insights-config'
import { moduleRoute, sortedModules } from '#kestrel-admin/utils/insights-format'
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

const module = ref(
  typeof route.query.module === 'string' && moduleOptions.value.some((o) => o.value === route.query.module)
    ? route.query.module
    : '',
)

const rows = computed(() => configRows(props.manifest))
const matching = computed(() => rows.value.filter((r) => configRowMatches(r, query.value, module.value)))
const counts = computed(() => configCounts(matching.value))
const visible = computed(() =>
  filter.value === 'all' ? matching.value : matching.value.filter((r) => r.category === filter.value),
)

const filterOptions = computed(() =>
  (['all', 'notOk', 'default', 'ok'] as const).map((value) => ({
    value,
    label: t(`insights.config.filter.${value}`),
    count: counts.value[value],
  })),
)

function setFilter(value: unknown) {
  if (value === 'all' || value === 'notOk' || value === 'default' || value === 'ok') filter.value = value
}

const countKey = computed(() => (rows.value.length === 1 ? 'insights.configCount_one' : 'insights.configCount_other'))
</script>

<template>
  <section class="insights-config-tab">
    <KestrelInsightsListBar
      v-if="rows.length > 0"
      v-model="query"
      :label="t('insights.configFilterLabel')"
      :placeholder="t('insights.config.searchPlaceholder')"
      :count="t(countKey, { shown: visible.length, total: rows.length })"
    >
      <template #lead>
        <div class="insights-config-tab__segment ui-help-pair">
          <KestrelUiButtonGroup
            :model-value="filter"
            :options="filterOptions"
            :aria-label="t('insights.config.statusFilter')"
            @update:model-value="setFilter"
          />
          <KestrelUiFieldHelp :name="t('insights.config.statusFilter')">{{
            t('insights.config.statusFilterHelp')
          }}</KestrelUiFieldHelp>
        </div>
      </template>
      <div class="insights-config-tab__module-filter">
        <span id="insights-config-module-label" class="insights-config-tab__module-label">{{
          t('insights.config.module')
        }}</span>
        <KestrelUiSelect
          v-model="module"
          :options="moduleOptions"
          slim
          aria-labelledby="insights-config-module-label"
        />
      </div>
    </KestrelInsightsListBar>

    <KestrelUiTableScroll class="insights-config-tab__body" :label="t('insights.tabs.config')">
      <KestrelInsightsConfigTable v-if="visible.length > 0" :rows="visible" show-module sticky />

      <KestrelUiEmptyState
        v-else-if="rows.length === 0"
        icon="sliders"
        :title="t('insights.config.noVariables')"
        :description="t('insights.config.noVariablesHint')"
      />
      <KestrelUiEmptyState
        v-else
        icon="sliders"
        :title="t('insights.noConfigVariables')"
        :description="t('insights.noConfigVariablesHint')"
      />

      <div v-if="modulesWithoutConfig.length > 0" class="insights-config-tab__rest">
        <KestrelUiButton
          variant="secondary"
          size="sm"
          :icon="showModulesWithoutConfig ? 'chevron-up' : 'chevron-down'"
          :aria-expanded="showModulesWithoutConfig"
          aria-controls="insights-config-without"
          @click="showModulesWithoutConfig = !showModulesWithoutConfig"
        >
          {{
            t(
              modulesWithoutConfig.length === 1
                ? 'insights.modulesWithoutConfig_one'
                : 'insights.modulesWithoutConfig_other',
              { count: modulesWithoutConfig.length },
            )
          }}
        </KestrelUiButton>
        <div v-show="showModulesWithoutConfig" id="insights-config-without" class="insights-config-tab__rest-list">
          <NuxtLink
            v-for="m in modulesWithoutConfig"
            :key="m.name"
            class="insights-config-tab__rest-link"
            :to="moduleRoute(m.name)"
            >{{ m.name }}</NuxtLink
          >
        </div>
      </div>
    </KestrelUiTableScroll>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-config-tab {
    display: flex;
    flex-direction: column;
    min-height: 0;
    flex: 1 1 auto;
    overflow: hidden;

    &__segment {
      display: flex;
    }

    &__module-filter {
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
      min-inline-size: 0;
    }

    &__module-label {
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__rest {
      position: sticky;
      inset-inline-start: 0;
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
}
</style>
