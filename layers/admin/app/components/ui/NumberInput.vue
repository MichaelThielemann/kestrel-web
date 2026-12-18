<script setup lang="ts">
import { computed } from 'vue'

defineOptions({ inheritAttrs: false })

withDefaults(
  defineProps<{
    min?: number
    max?: number
    step?: number | 'any'
    placeholder?: string
    disabled?: boolean

    suffix?: string

    slim?: boolean
  }>(),
  { disabled: false, slim: false },
)

const model = defineModel<number | null>()

const text = computed<number | string>({
  get: () => model.value ?? '',
  set: (v) => { model.value = v === '' ? null : Number(v) },
})

function snapBack(el: HTMLInputElement) {
  if (el.validity?.badInput) el.value = model.value == null ? '' : String(model.value)
}
function onBlur(e: Event) {
  if (e.target instanceof HTMLInputElement) snapBack(e.target)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Enter' || e.isComposing) return
  if (!(e.target instanceof HTMLInputElement)) return
  const el = e.target
  if (el.validity?.badInput) { e.preventDefault(); snapBack(el) }
}
</script>

<template>
  <div v-if="suffix" class="ui-number-wrap" :class="{ 'ui-number-wrap--slim': slim }" :data-disabled="disabled || undefined">
    <input
      v-model="text"
      type="number"
      :min="min"
      :max="max"
      :step="step"
      :placeholder="placeholder"
      :disabled="disabled"
      class="ui-number-wrap__input"
      v-bind="$attrs"
      @blur="onBlur"
      @keydown="onKeydown"
    >
    <span class="ui-number-wrap__suffix" aria-hidden="true">{{ suffix }}</span>
  </div>
  <input
    v-else
    v-model="text"
    type="number"
    :min="min"
    :max="max"
    :step="step"
    :placeholder="placeholder"
    :disabled="disabled"
    class="ui-number"
    :class="{ 'ui-number--slim': slim }"
    v-bind="$attrs"
    @blur="onBlur"
    @keydown="onKeydown"
  >
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-number {
    @include mixins.input-base;
    @include mixins.input-placeholder;
    @include mixins.no-spin;
    width: 100%;
    font-family: inherit;

    &--slim {
      @include mixins.input-slim;
    }
  }

  .ui-number-wrap {
    @include mixins.field-frame(':has(.ui-number-wrap__input[aria-invalid="true"])', '[data-disabled]', ':has(.ui-number-wrap__input[readonly])', '.ui-number-wrap__input');
    display: flex;
    align-items: stretch;
    width: 100%;
    min-width: 0;
    overflow: hidden;

    &:has(.ui-number-wrap__input[aria-invalid='true']:focus) {
      @include mixins.field-ring;
    }
    &:has(.ui-number-wrap__input.is-warning) {
      border-color: var(--k-warning-icon);
      box-shadow: inset 0 0 0 var(--k-line) var(--k-warning-icon);
    }

    &__input {
      @include mixins.input-placeholder;
      @include mixins.no-spin;
      flex: 1 1 auto;
      min-width: 0;
      padding: var(--k-space-4) var(--k-space-8);
      border: 0;
      background: transparent;
      color: inherit;
      font-family: inherit;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);

      &:focus-visible {
        outline: none;
      }
      &:disabled {
        cursor: not-allowed;
      }
    }

    &__suffix {
      display: inline-flex;
      align-items: center;
      padding-inline: var(--k-space-8) var(--k-space-8);
      color: var(--k-text-muted);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      white-space: nowrap;
    }
  }

  .ui-number-wrap--slim {
    min-block-size: var(--k-h-control-sm);

    .ui-number-wrap__input {
      @include mixins.input-slim;
      border: 0;
    }
    .ui-number-wrap__suffix {
      padding-inline: var(--k-space-6);
    }
  }
}
</style>
