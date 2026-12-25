<script setup lang="ts">
defineProps<{ silent?: boolean; floating?: boolean }>()
</script>

<template>
  <p class="ui-loading-text" :class="{ 'ui-loading-text--floating': floating }" :role="silent ? undefined : 'status'">
    <KestrelUiSpinner :size="16" />
    <span><slot /></span>
  </p>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root-where} .ui-loading-text {
  display: flex;
  align-items: center;
  gap: var(--k-space-8);
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}

#{$root-where} .ui-loading-text--floating {
  padding: var(--k-space-6) var(--k-space-10);
  border: var(--k-line) solid var(--k-border-strong);
  border-radius: var(--k-radius-md);
  background: var(--k-bg-surface);
  box-shadow: var(--k-shadow-popover);
}
</style>
