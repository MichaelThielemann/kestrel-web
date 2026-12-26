<script setup lang="ts">
import { computed } from 'vue'
import { Primitive, ToggleGroupRoot, ToggleGroupItem } from 'reka-ui'
import UiIcon from './Icon.vue'
import UiTooltip from './Tooltip.vue'
import UiWarningMark from './WarningMark.vue'
import type { IconName } from '../../utils/icons'
import { boundaryCast } from '#kestrel/cast'

const props = withDefaults(
  defineProps<{
    options: { label: string; value: string; icon?: IconName; count?: number; mark?: string; disabled?: boolean }[]
    multiple?: boolean
    disabled?: boolean
    checkmark?: boolean
    iconOnly?: boolean
    block?: boolean
  }>(),
  { multiple: false, disabled: false, checkmark: false, iconOnly: false, block: false },
)

const model = defineModel<string | string[] | null>()

const current = computed(() =>
  props.multiple ? (Array.isArray(model.value) ? model.value : []) : (model.value ?? null),
)

function chosen(value: string): boolean {
  return Array.isArray(current.value) ? current.value.includes(value) : current.value === value
}

function onUpdate(v: unknown) {
  if (props.multiple) model.value = Array.isArray(v) ? boundaryCast<string[]>(v, 'dom') : []
  else model.value = v ? boundaryCast<string>(v, 'dom') : null
}
</script>

<template>
  <ToggleGroupRoot
    :model-value="current"
    :type="multiple ? 'multiple' : 'single'"
    :disabled="disabled"
    class="ui-btngroup"
    :class="{ 'ui-btngroup--pills': multiple, 'ui-btngroup--icons': iconOnly, 'ui-btngroup--block': block }"
    @update:model-value="onUpdate"
  >
    <component :is="iconOnly ? UiTooltip : Primitive" v-for="o in options" :key="o.value" v-bind="iconOnly ? {} : { asChild: true }">
      <ToggleGroupItem
        :value="o.value"
        :disabled="disabled || o.disabled"
        class="ui-btngroup__item"
      >
        <UiIcon v-if="(checkmark || multiple) && chosen(o.value)" name="check" :size="multiple ? 14 : 16" />
        <UiIcon v-else-if="o.icon" :name="o.icon" :size="multiple ? 14 : 16" />
        <span v-if="iconOnly" class="ui-btngroup__vh">{{ o.label }}</span>
        {{ iconOnly ? '' : o.label }}
        <span v-if="o.count !== undefined" class="ui-btngroup__count">{{ o.count }}</span>
        <UiWarningMark v-if="o.mark" :label="o.mark" />
      </ToggleGroupItem>
      <template v-if="iconOnly" #content>{{ o.label }}</template>
    </component>
  </ToggleGroupRoot>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-btngroup {
    display: inline-flex;
    flex-wrap: wrap;
    gap: var(--k-space-2);
    padding: var(--k-space-2);
    border-radius: var(--k-radius-md);
    width: fit-content;
    min-width: min-content;
    max-width: 100%;
    background: var(--k-bg-active);

    @include mixins.group-frame;

    &:not(.ui-btngroup--pills):is([aria-invalid='true'], .is-warning) {
      padding: calc(var(--k-space-2) - var(--k-line));
      margin: 0;
    }

    &__item {
      display: inline-flex;
      flex: 1 1 auto;
      align-items: center;
      justify-content: center;
      gap: var(--k-space-6);
      min-block-size: var(--k-h-control-sm);
      padding: 0 var(--k-space-10);
      border: 0;
      border-radius: var(--k-radius-sm);
      background: transparent;
      color: var(--k-text);
      font-family: inherit;
      font-size: var(--k-text-md);
      font-weight: var(--k-weight-medium);
      line-height: var(--k-leading-md);
      cursor: pointer;

      @include mixins.hover {
        &:not([aria-pressed='true'], [data-disabled], :disabled) {
          background: var(--k-bg-subtle);
        }
      }

      &:focus-visible {
        @include mixins.field-ring;
      }

      &[aria-pressed='true'] {
        background: var(--k-bg-surface);
        box-shadow: inset 0 0 0 var(--k-line-strong) var(--k-accent);
        color: var(--k-accent);
        font-weight: var(--k-weight-semibold);
      }
      &[data-disabled],
      &:disabled {
        color: var(--k-disabled-text);
        cursor: not-allowed;
      }
      &[data-disabled][aria-pressed='true'] {
        box-shadow: inset 0 0 0 var(--k-line-strong) var(--k-disabled-text);
      }
    }

    &--block {
      width: 100%;
    }

    &--block,
    &--pills {
      min-width: 0;

      .ui-btngroup__item {
        min-width: 0;
        max-width: 100%;
        overflow-wrap: anywhere;
      }
    }

    &--icons .ui-btngroup__item {
      min-inline-size: var(--k-h-row);
      padding: 0 var(--k-space-6);
    }

    &__vh {
      @include mixins.sr-only;
    }

    &__count {
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-variant-numeric: tabular-nums;
      font-weight: var(--k-weight-regular);
    }

    &--pills {
      gap: var(--k-space-6);
      background: transparent;

      &:not([aria-invalid='true'], .is-warning) {
        padding: 0;
        border-radius: 0;
      }

      &:is([aria-invalid='true'], .is-warning) {
        max-width: calc(100% + 2 * var(--k-space-4));
      }

      .ui-btngroup__item {
        flex: 0 1 auto;
        padding: 0 var(--k-space-12);
        border-radius: var(--k-radius-full);
        background: var(--k-bg-surface);
        box-shadow: inset 0 0 0 var(--k-line) var(--k-border-strong);
        font-weight: var(--k-weight-medium);

        @include mixins.hover {
          &:not([aria-pressed='true'], [data-disabled], :disabled) {
            background: var(--k-bg-subtle);
          }
          &[aria-pressed='true']:not([data-disabled], :disabled) {
            background: var(--k-accent-tint-hover);
            color: var(--k-accent-hover);
          }
        }
        &[aria-pressed='true'] {
          background: var(--k-accent-tint);
          box-shadow: inset 0 0 0 var(--k-line-strong) var(--k-accent);
          font-weight: var(--k-weight-semibold);

          &:active:not([data-disabled], :disabled) {
            background: var(--k-accent-tint-active);
            color: var(--k-accent-active);
          }
        }
        &[data-disabled],
        &:disabled {
          background: var(--k-disabled-bg);
          box-shadow: inset 0 0 0 var(--k-line) var(--k-disabled-border);
        }
        &[data-disabled][aria-pressed='true'] {
          box-shadow: inset 0 0 0 var(--k-line-strong) var(--k-disabled-text);
        }
      }
    }
  }
}
</style>
