<script setup lang="ts">
import { computed } from 'vue'
import type { ProgressTone } from '../../utils/progress-row'

const props = withDefaults(
  defineProps<{ value?: number; label: string; valueText?: string; size?: 'sm' | 'md'; tone?: ProgressTone }>(),
  { size: 'md', tone: 'default' },
)

const clamped = computed(() =>
  props.value === undefined ? undefined : Math.min(100, Math.max(0, Math.round(props.value))),
)
</script>

<template>
  <div
    class="ui-progress"
    :class="[`ui-progress--${size}`, `ui-progress--${tone}`, { 'ui-progress--indeterminate': clamped === undefined }]"
    role="progressbar"
    :aria-label="label"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="clamped"
    :aria-valuetext="valueText"
  >
    <span class="ui-progress__bar" :style="clamped !== undefined ? { width: `${clamped}%` } : undefined" />
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-progress {
    --ui-progress-fill: var(--k-accent);
    height: var(--k-space-6);
    border-radius: var(--k-radius-full);
    background: var(--k-bg-active);
    overflow: hidden;
  }

  .ui-progress--sm {
    height: var(--k-space-4);
  }

  .ui-progress--success {
    --ui-progress-fill: var(--k-success);
  }

  .ui-progress--warning {
    --ui-progress-fill: var(--k-warning-icon);
  }

  .ui-progress--danger {
    --ui-progress-fill: var(--k-danger);
  }

  .ui-progress--muted {
    --ui-progress-fill: var(--k-text-secondary);
  }

  .ui-progress__bar {
    display: block;
    height: 100%;
    background: var(--ui-progress-fill);
    transition: width var(--k-duration) var(--k-ease);
  }

  .ui-progress--indeterminate .ui-progress__bar {
    width: 100%;
    background-image: repeating-linear-gradient(135deg, var(--ui-progress-fill) 0 6px, var(--k-bg-active) 6px 12px);
  }

  @media (prefers-reduced-motion: reduce) {
    .ui-progress__bar {
      transition: none;
    }
  }
}
</style>
