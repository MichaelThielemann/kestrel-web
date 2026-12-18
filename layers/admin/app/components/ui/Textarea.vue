<script setup lang="ts">
import { computed, useAttrs } from 'vue'

const props = withDefaults(
  defineProps<{
    rows?: number
    placeholder?: string
    disabled?: boolean
  }>(),
  { rows: 4, disabled: false },
)

const model = defineModel<string | null>()
const attrs = useAttrs()
const shownPlaceholder = computed(() => (attrs.readonly !== undefined && attrs.readonly !== false ? '—' : props.placeholder))
</script>

<template>
  <textarea
    v-model="model"
    :rows="rows"
    :placeholder="shownPlaceholder"
    :disabled="disabled"
    class="ui-textarea"
  />
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-textarea {
    @include mixins.input-base;
    @include mixins.input-placeholder;
    width: 100%;
    padding-block: var(--k-space-6);
    font-family: inherit;
    resize: vertical;

    &[readonly],
    &:disabled {
      resize: none;
    }
  }
}
</style>
