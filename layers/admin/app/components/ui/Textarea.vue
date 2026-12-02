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
    width: 100%;
    font-family: inherit;
    line-height: var(--leading-normal);
    resize: vertical;

    &::placeholder {
      color: var(--color-text-muted);
    }
  }
}
</style>
