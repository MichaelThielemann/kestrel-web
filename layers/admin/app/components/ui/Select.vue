<script setup lang="ts">
import { computed } from 'vue'
import UiIcon from './Icon.vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    options: { label: string; value: string }[]
    placeholder?: string
    disabled?: boolean
    slim?: boolean
  }>(),
  { disabled: false, slim: false },
)

const model = defineModel<string | null>()
const showsPlaceholder = computed(() => !!props.placeholder && (model.value === null || model.value === undefined || model.value === ''))
const selectedLabel = computed(() => props.options.find((o) => o.value === model.value)?.label)
</script>

<template>
  <span class="ui-select" :class="{ 'ui-select--slim': slim }">
    <select v-model="model" :disabled="disabled" :title="selectedLabel" class="ui-select__field" :class="{ 'ui-select__field--placeholder': showsPlaceholder }" v-bind="$attrs">
      <option v-if="placeholder" :value="model === '' ? '' : null" disabled>{{ placeholder }}</option>
      <option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option>
    </select>
    <UiIcon name="chevron-down" :size="14" class="ui-select__icon" />
  </span>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-select {
    position: relative;
    display: block;
    width: 100%;

    &--slim {
      display: inline-block;
      width: auto;
    }
  }
  .ui-select__field {
    @include mixins.input-base;
    width: 100%;
    appearance: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: inherit;

    padding-right: calc(var(--k-space-8) + var(--k-icon-sm) + var(--k-space-6));
    cursor: pointer;

    &:disabled {
      cursor: not-allowed;
    }
  }
  .ui-select__field--placeholder:not(:disabled) {
    color: var(--k-text-muted);
  }
  .ui-select__field--placeholder option {
    color: var(--k-text);
  }
  .ui-select--slim .ui-select__field {
    @include mixins.input-slim;
    padding-right: calc(var(--k-space-6) + var(--k-icon-sm) + var(--k-space-6));
  }
  .ui-select--slim .ui-select__icon {
    right: var(--k-space-6);
  }
  .ui-select__icon {
    position: absolute;
    top: 50%;
    right: var(--k-space-8);
    transform: translateY(-50%);
    pointer-events: none;
    color: var(--k-text-secondary);
  }
  .ui-select:has(.ui-select__field:disabled) .ui-select__icon {
    color: var(--k-disabled-text);
  }
}
</style>
