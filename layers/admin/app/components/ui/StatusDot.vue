<script setup lang="ts">
defineProps<{ tone?: 'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'danger'; label?: string }>()
</script>

<template>
  <span
    class="ui-status-dot"
    :data-tone="tone ?? 'neutral'"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : true"
  />
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root-where} .ui-status-dot {
  display: block;
  flex: none;
  inline-size: var(--k-space-6);
  block-size: var(--k-space-6);
  border-radius: var(--k-radius-full);
  background: var(--k-text-muted);

  &[data-tone='accent'] {
    background: var(--k-accent);
  }

  &[data-tone='info'] {
    background: var(--k-info);
  }

  &[data-tone='success'] {
    background: var(--k-success);
  }

  &[data-tone='warning'] {
    background: var(--k-warning-icon);
  }

  &[data-tone='danger'] {
    background: var(--k-danger);
  }
}

@media (forced-colors: active) {
  #{$root-where} .ui-status-dot {
    background: CanvasText;
  }
}
</style>
