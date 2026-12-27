<script setup lang="ts">
import { computed, useAttrs, useId } from 'vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    label: string
    min?: number
    max?: number
    step?: number | 'any'
    valueText?: string
    showValue?: boolean
    hideLabel?: boolean
    disabled?: boolean
  }>(),
  { min: 0, max: 100, step: 1, showValue: false, hideLabel: false, disabled: false },
)

const model = defineModel<number>({ required: true })
const id = useId()
const attrs = useAttrs()
const rootAttrs = computed(() => ({ class: attrs.class, style: attrs.style }))
const inputAttrs = computed(() =>
  Object.fromEntries(Object.entries(attrs).filter(([name]) => name !== 'class' && name !== 'style')),
)

const fill = computed(() => {
  const span = props.max - props.min
  const share = span > 0 ? (model.value - props.min) / span : 0
  return `${Math.min(1, Math.max(0, share)) * 100}%`
})

const value = computed<number>({
  get: () => model.value,
  set: (next) => {
    const number = Number(next)
    if (Number.isFinite(number)) model.value = number
  },
})
</script>

<template>
  <div
    class="ui-slider"
    v-bind="rootAttrs"
    :style="{ '--ui-slider-fill': fill }"
    :data-disabled="disabled || undefined"
  >
    <label :for="id" class="ui-slider__label" :class="{ 'ui-slider__label--hidden': hideLabel }">{{ label }}</label>
    <input
      :id="id"
      v-model.number="value"
      type="range"
      class="ui-slider__input"
      :min="min"
      :max="max"
      :step="step"
      :disabled="disabled"
      :aria-valuetext="valueText"
      v-bind="inputAttrs"
    />
    <span v-if="showValue" class="ui-slider__value" aria-hidden="true">{{ valueText ?? model }}</span>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

@mixin slider-track {
  box-sizing: border-box;
  height: 6px;
  border: var(--k-line) solid var(--k-border-strong);
  border-radius: var(--k-radius-full);
  background: linear-gradient(
    to right,
    var(--ui-slider-color) var(--ui-slider-fill),
    var(--k-bg-surface) var(--ui-slider-fill)
  );
}

@mixin slider-thumb {
  box-sizing: border-box;
  width: 18px;
  height: 18px;
  border: var(--k-line-strong) solid var(--ui-slider-color);
  border-radius: var(--k-radius-full);
  background: var(--k-bg-surface);
}

#{$root} {
  .ui-slider {
    --ui-slider-color: var(--k-accent);

    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: var(--k-space-8);
    row-gap: var(--k-space-2);
    min-width: 0;

    &__label {
      grid-column: 1 / -1;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
      white-space: nowrap;

      &--hidden {
        @include mixins.sr-only;
      }
    }

    &__value {
      min-inline-size: 4ch;
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      font-variant-numeric: tabular-nums;
      line-height: var(--k-leading-sm);
      text-align: end;
      white-space: nowrap;
    }

    &[data-disabled] .ui-slider__value {
      color: var(--k-text-muted);
    }

    &__input {
      min-width: 0;
      min-height: var(--k-h-target-min);
      margin: 0;
      background: transparent;
      appearance: none;
      cursor: pointer;

      &:last-child {
        grid-column: 1 / -1;
      }

      &::-webkit-slider-runnable-track {
        @include slider-track;
      }
      &::-moz-range-track {
        @include slider-track;
      }
      &::-webkit-slider-thumb {
        @include slider-thumb;
        margin-top: -7px;
        appearance: none;
      }
      &::-moz-range-thumb {
        @include slider-thumb;
      }

      &:focus-visible {
        outline: none;

        &::-webkit-slider-thumb {
          @include mixins.field-ring;
        }
        &::-moz-range-thumb {
          @include mixins.field-ring;
        }
      }
    }

    @include mixins.hover {
      &:not([data-disabled]) {
        --ui-slider-color: var(--k-accent-hover);
      }
    }

    &[data-disabled] {
      --ui-slider-color: var(--k-disabled-fill);

      .ui-slider__label {
        color: var(--k-disabled-text);
      }
      .ui-slider__input {
        cursor: not-allowed;

        &::-webkit-slider-runnable-track {
          border-color: var(--k-disabled-border);
        }
        &::-moz-range-track {
          border-color: var(--k-disabled-border);
        }
        &::-webkit-slider-thumb {
          background: var(--k-bg-subtle);
        }
        &::-moz-range-thumb {
          background: var(--k-bg-subtle);
        }
      }
    }
  }
}
</style>
