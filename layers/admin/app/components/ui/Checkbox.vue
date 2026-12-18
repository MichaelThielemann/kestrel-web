<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    disabled?: boolean

    indeterminate?: boolean
    standalone?: boolean
  }>(),
  { disabled: false, indeterminate: false, standalone: false },
)

const model = defineModel<boolean>({ default: false })

const input = ref<HTMLInputElement | null>(null)
function syncIndeterminate() {
  if (input.value) input.value.indeterminate = props.indeterminate
}
onMounted(syncIndeterminate)
watch(() => props.indeterminate, syncIndeterminate)
</script>

<template>
  <label v-if="standalone" class="ui-checkbox-target" :class="{ 'ui-checkbox-target--disabled': disabled }">
    <input
      ref="input"
      v-bind="$attrs"
      v-model="model"
      type="checkbox"
      :disabled="disabled"
      class="ui-checkbox"
    >
  </label>
  <input
    v-else
    ref="input"
    v-bind="$attrs"
    v-model="model"
    type="checkbox"
    :disabled="disabled"
    class="ui-checkbox"
  >
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

$mark: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7'/%3E%3C/svg%3E";
$dash: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='3' stroke-linecap='round'%3E%3Cpath d='M5 12h14'/%3E%3C/svg%3E";

#{$root} {
  .ui-checkbox {
    position: relative;
    flex: none;
    box-sizing: border-box;
    width: 18px;
    height: 18px;
    margin: 0;
    border: var(--k-line-strong) solid var(--k-border-strong);
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-surface);
    appearance: none;
    cursor: pointer;

    &::before {
      content: '';
      position: absolute;
      inset: 0;
      display: none;
      background: var(--k-on-accent);
      mask: center / 12px 12px no-repeat url('#{$mark}');
    }

    &:checked,
    &:indeterminate {
      border-color: var(--k-accent);
      background: var(--k-accent);

      &::before {
        display: block;
      }
    }
    &:indeterminate::before {
      mask-image: url('#{$dash}');
    }

    @include mixins.hover {
      &:not(:disabled, [aria-disabled='true']) {
        border-color: var(--k-text-muted);
        background: var(--k-bg-subtle);
      }
      &:not(:disabled, [aria-disabled='true']):is(:checked, :indeterminate) {
        border-color: var(--k-accent-hover);
        background: var(--k-accent-hover);
      }
    }

    &:focus-visible {
      @include mixins.field-ring;
    }

    &:disabled,
    &[aria-disabled='true'] {
      border-color: var(--k-disabled-border);
      background: var(--k-disabled-bg);
      cursor: not-allowed;

      &:is(:checked, :indeterminate) {
        border-color: var(--k-disabled-fill);
        background: var(--k-disabled-fill);

        &::before {
          background: var(--k-bg-subtle);
        }
      }
    }
  }

  @media (forced-colors: active) {
    .ui-checkbox::before {
      background: CanvasText;
    }
    .ui-checkbox:is(:disabled, [aria-disabled='true']),
    .ui-checkbox:is(:disabled, [aria-disabled='true']):is(:checked, :indeterminate) {
      border-color: GrayText;
    }
    .ui-checkbox:is(:disabled, [aria-disabled='true']):is(:checked, :indeterminate)::before {
      background: GrayText;
    }
  }

  .ui-checkbox-target {
    display: inline-grid;
    place-items: center;
    min-width: var(--k-h-target-min);
    min-height: var(--k-h-target-min);
    cursor: pointer;

    &--disabled { cursor: not-allowed; }
  }
}
</style>
