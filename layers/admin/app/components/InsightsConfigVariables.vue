<script setup lang="ts">
import { computed } from 'vue'
import type { InsightsConfigVariable } from '#kestrel-admin/types/api'
import { configCategory } from '../utils/insights-config'
import { useT } from '#kestrel-admin/composables/useT'
import UiTableScroll from './ui/TableScroll.vue'

const props = withDefaults(
  defineProps<{ variables: InsightsConfigVariable[]; labelledBy?: string; scroll?: boolean }>(),
  { scroll: true },
)
const { t } = useT()

const rows = computed(() =>
  props.variables.map((variable) => ({ module: '', variable, category: configCategory(variable) })),
)

const regionLabel = computed(() => (props.labelledBy === undefined ? t('insights.configScrollRegion') : undefined))
const wrapper = computed(() =>
  props.scroll
    ? { label: t('insights.configScrollRegion') }
    : {
        class: 'insights-config__scroll',
        role: 'region',
        tabindex: 0,
        'aria-labelledby': props.labelledBy,
        'aria-label': regionLabel.value,
      },
)
</script>

<template>
  <div class="insights-config">
    <KestrelUiEmptyState v-if="variables.length === 0" icon="sliders" :title="t('insights.noVariables')" />
    <component :is="scroll ? UiTableScroll : 'div'" v-else v-bind="wrapper">
      <KestrelInsightsConfigTable :rows="rows" status-hints :sticky="scroll" :aria-labelledby="labelledBy" />
    </component>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-config__scroll {
    max-width: 100%;
    overflow-x: auto;
    overflow-y: hidden;

    &:focus-visible {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: calc(-1 * var(--k-focus-width));
    }
  }
}
</style>
