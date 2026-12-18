<script setup lang="ts">
import { computed } from 'vue'
import { ToggleGroupRoot, ToggleGroupItem } from 'reka-ui'
import UiIcon from './Icon.vue'
import type { IconName } from '../../utils/icons'
import { boundaryCast } from '#kestrel/cast'

const props = withDefaults(
  defineProps<{
    options: { label: string; value: string; icon?: IconName }[]
    multiple?: boolean
    disabled?: boolean
    checkmark?: boolean
  }>(),
  { multiple: false, disabled: false, checkmark: false },
)

const model = defineModel<string | string[] | null>()

const current = computed(() =>
  props.multiple ? (Array.isArray(model.value) ? model.value : []) : (model.value ?? undefined),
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
    @update:model-value="onUpdate"
  >
    <ToggleGroupItem
      v-for="o in options"
      :key="o.value"
      :value="o.value"
      :disabled="disabled"
      class="ui-btngroup__item"
    >
      <UiIcon v-if="checkmark && chosen(o.value)" name="check" :size="15" />
      <UiIcon v-else-if="o.icon" :name="o.icon" :size="15" />
      {{ o.label }}
    </ToggleGroupItem>
  </ToggleGroupRoot>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-btngroup {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 1px;
    border: 1px solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    overflow: hidden;
    width: fit-content;
    min-width: min-content;
    max-width: 100%;
    background: var(--k-border-strong);

    &__item {
      @include mixins.focus-ring;
      display: inline-flex;
      flex: 1 1 auto;
      align-items: center;
      justify-content: center;
      gap: var(--k-space-4);
      padding: var(--k-space-6) var(--k-space-8);
      border: 0;
      background: var(--k-bg-surface);
      color: var(--k-text);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      cursor: pointer;

      &:hover {
        background: var(--k-bg-subtle);
      }

      &[data-state='on'] {
        background: var(--k-accent-tint);
        color: var(--k-accent);
        font-weight: var(--k-weight-medium);
      }
      &[data-disabled] {
        opacity: 0.6;
        cursor: not-allowed;
      }
    }
  }
}
</style>
