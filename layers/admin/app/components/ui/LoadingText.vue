<script setup lang="ts">
defineProps<{ silent?: boolean }>()
</script>

<template>
  <p class="ui-loading-text" :role="silent ? undefined : 'status'">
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
</style>
