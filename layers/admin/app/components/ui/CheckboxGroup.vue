<script setup lang="ts">
import { computed } from 'vue'
import UiBadge from './Badge.vue'
import UiCheckbox from './Checkbox.vue'
import UiWarningMark from './WarningMark.vue'

withDefaults(
  defineProps<{
    options: { label: string; value: string; badge?: string; mark?: string; disabled?: boolean }[]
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
    <UiCheckbox
      v-for="o in options"
      :key="o.value"
      :label="o.label"
      :model-value="selected.includes(o.value)"
      :disabled="disabled || o.disabled"
      @update:model-value="(c) => toggle(o.value, c)"
    >
      <UiBadge v-if="o.badge" variant="warning">{{ o.badge }}</UiBadge>
      <UiWarningMark v-if="o.mark" :label="o.mark" />
    </UiCheckbox>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-checkbox-group {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-2);

    @include mixins.group-frame;
  }
}
</style>
