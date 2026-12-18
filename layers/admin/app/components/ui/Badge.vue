<script setup lang="ts">
withDefaults(defineProps<{ variant?: 'muted' | 'counter' | 'warning' }>(), { variant: 'muted' })
</script>

<template>
  <span class="ui-badge" :data-variant="variant"><slot /></span>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-badge {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    min-block-size: 1.25rem;
    padding-inline: var(--k-space-6);
    border: 1px solid transparent;
    border-radius: var(--k-radius-sm);
    font-size: var(--k-text-sm);
    font-weight: var(--k-weight-medium);
    line-height: 1;
    white-space: nowrap;

    &[data-variant='muted'] {
      background: var(--k-bg-subtle);
      border-color: var(--k-border);
      color: var(--k-text-secondary);
    }

    &[data-variant='warning'] {
      background: var(--k-bg-subtle);
      border-color: var(--k-warning-icon);
      color: var(--k-warning-text);
    }

    &[data-variant='counter'] {
      justify-content: center;
      min-inline-size: 1.25rem;
      padding-inline: var(--k-space-4);
      border-radius: var(--k-radius-full);
      background: var(--k-bg-inverse);
      color: var(--k-on-inverse);
      font-variant-numeric: tabular-nums;
    }
  }
}
</style>
