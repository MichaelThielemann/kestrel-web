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
    width: 100%;

    &::placeholder {
      color: var(--k-text-secondary);
    }
    &--slim {
      @include mixins.input-slim;
    }
  }

  .ui-number-wrap {
    display: flex;
    align-items: stretch;
    width: 100%;
    min-width: 0;
    border: 1px solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-surface);
    overflow: hidden;

    &:focus-within {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: calc(-1 * var(--k-focus-width));
    }
    &[data-disabled] {
      opacity: 0.6;
      cursor: not-allowed;
    }

    &:has(.ui-number-wrap__input[aria-invalid='true']) {
      border-color: var(--k-danger);
    }

    &__input {
      flex: 1 1 auto;
      min-width: 0;
      padding: var(--k-space-6) var(--k-space-10);
      border: 0;
      background: transparent;
      color: var(--k-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);

      &:focus-visible {
        outline: none;
      }
      &::placeholder {
        color: var(--k-text-secondary);
      }
      &:disabled {
        cursor: not-allowed;
      }
    }

    &__suffix {
      display: inline-flex;
      align-items: center;
      padding-inline: var(--k-space-8);
      background: var(--k-bg-subtle);
      color: var(--k-text-secondary);
      border-left: 1px solid var(--k-border-strong);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      white-space: nowrap;
    }
  }

  .ui-number-wrap--slim {
    .ui-number-wrap__input {
      @include mixins.input-slim;
    }
    .ui-number-wrap__suffix {
      padding-inline: var(--k-space-6);
    }
  }
}
</style>
