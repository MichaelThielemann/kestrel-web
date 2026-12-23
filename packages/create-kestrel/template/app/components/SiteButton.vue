<script setup lang="ts">
defineProps<{ busy?: boolean }>()
</script>

<template>
  <button type="button" class="site-button" :aria-disabled="busy || undefined"><slot /></button>
</template>

<style lang="scss">
.site-button {
  justify-self: start;
  min-height: 2.75rem;
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-accent);
  font: inherit;
  cursor: pointer;

  &[aria-disabled='true'] {
    border-color: var(--color-text-muted);
    color: var(--color-text-muted);
    cursor: progress;
  }
  &:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }
}
</style>
