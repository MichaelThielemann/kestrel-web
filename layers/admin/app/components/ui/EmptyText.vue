<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'

const props = withDefaults(defineProps<{
  as?: 'p' | 'span' | 'td'
  size?: 'sm' | 'md'
  value?: string | number | null
}>(), { as: 'p', size: 'md', value: undefined })

const present = computed(() => props.value !== undefined && props.value !== null && props.value !== '' && props.value !== '—')
const root = useTemplateRef<HTMLElement>('root')

defineExpose({ focus: () => root.value?.focus() })
</script>

<template>
  <template v-if="present">{{ value }}</template>
  <component :is="as" v-else ref="root" class="ui-empty-text" :class="{ 'ui-empty-text--sm': size === 'sm' }"><slot>—</slot></component>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root-where} .ui-empty-text {
  color: var(--k-text-secondary);

  &--sm {
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }
}
</style>
