<script setup lang="ts">
import Mark from './Mark.vue'
</script>

<template>
  <span class="ui-brand-mark" aria-hidden="true"><Mark :size="24" /></span>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-brand-mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    border-radius: var(--k-radius-lg);
    background: var(--k-accent);
    color: var(--k-on-accent);
  }
}
</style>
