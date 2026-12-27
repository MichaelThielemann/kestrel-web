<script setup lang="ts">
import UiIcon from './Icon.vue'

defineProps<{ label: string }>()
</script>

<template>
  <span class="ui-warning-mark"
    ><UiIcon name="triangle-alert" :size="14" /><span class="ui-warning-mark__text">{{ label }}</span></span
  >
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-warning-mark {
    display: inline-flex;
    flex: none;
    align-items: center;
    color: var(--k-warning-icon);
  }

  .ui-warning-mark__text {
    @include mixins.sr-only;
  }
}
</style>
