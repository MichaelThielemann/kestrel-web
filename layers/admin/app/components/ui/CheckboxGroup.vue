<script setup lang="ts">
import { computed } from 'vue'
import UiBadge from './Badge.vue'
import UiCheckbox from './Checkbox.vue'

withDefaults(
  defineProps<{
    options: { label: string; value: string; badge?: string; disabled?: boolean }[]
    disabled?: boolean
  }>(),
  { disabled: false },
)

const model = defineModel<string[]>()
const selected = computed(() => model.value ?? [])

function toggle(value: string, checked: boolean) {
  const set = new Set(selected.value)
  if (checked) set.add(value)
  else set.delete(value)
  model.value = [...set]
}
</script>

<template>
  <div class="ui-checkbox-group" role="group">
    <label v-for="o in options" :key="o.value" class="ui-checkbox-group__item">
      <UiCheckbox
        :model-value="selected.includes(o.value)"
        :disabled="disabled || o.disabled"
        @update:model-value="(c) => toggle(o.value, c)"
      />
      <span>{{ o.label }}</span>
      <UiBadge v-if="o.badge" variant="warning">{{ o.badge }}</UiBadge>
    </label>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-checkbox-group {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-2);

    &__item {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--k-space-8);
      min-block-size: 26px;
      cursor: pointer;

      &:has(input:disabled) {
        color: var(--k-disabled-text);
        cursor: not-allowed;
      }
    }
  }
}
</style>
