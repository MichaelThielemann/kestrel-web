<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    variant?: 'info' | 'success' | 'warning' | 'error'
    live?: 'auto' | 'off'
  }>(),
  { variant: 'info', live: 'auto' },
)

const role = computed(() => {
  if (props.live === 'off') return 'note'
  return props.variant === 'error' || props.variant === 'warning' ? 'alert' : 'status'
})
</script>

<template>
  <div class="ui-alert" :class="`ui-alert--${variant}`" :role="role">
    <p v-if="$slots.title?.()?.[0]" class="ui-alert__title"><slot name="title" /></p>
    <div class="ui-alert__body"><slot /></div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-alert {
    padding: var(--k-space-8) var(--k-space-10);
    border: 1px solid var(--k-border);
    border-inline-start-width: 4px;
    border-radius: var(--k-radius-md);
    background: var(--k-bg-surface);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);

    &__title {
      font-weight: var(--k-weight-bold);
      margin-bottom: var(--k-space-4);
    }

    &--info {
      border-inline-start-color: var(--k-accent);
    }
    &--success {
      border-inline-start-color: var(--k-success);
    }
    &--warning {
      border-inline-start-color: var(--k-warning-icon);
    }
    &--error {
      border-inline-start-color: var(--k-danger);
    }
  }
}
</style>
