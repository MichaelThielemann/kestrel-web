<script setup lang="ts">
defineProps<{ label: string; hint?: string }>()
</script>

<template>
  <p class="section-label ui-help-pair">
    <span class="section-label__text">{{ label }}</span>
    <KestrelUiFieldHelp v-if="hint" :name="label">{{ hint }}</KestrelUiFieldHelp>
  </p>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .section-label {
    display: flex;
    margin: 0;
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    font-weight: var(--k-weight-medium);
    color: var(--k-text-secondary);
  }
}
</style>
