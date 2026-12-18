<script setup lang="ts">
import { computed } from 'vue'
import type { IconName } from '../../utils/icons'

const props = withDefaults(
  defineProps<{
    variant?: 'muted' | 'info' | 'success' | 'warning' | 'danger' | 'counter'
    icon?: IconName
  }>(),
  { variant: 'muted', icon: undefined },
)

const glyph = computed<IconName | undefined>(() => props.icon ?? (props.variant === 'danger' ? 'triangle-alert' : undefined))
</script>

<template>
  <span class="ui-badge" :data-variant="variant">
    <KestrelUiIcon v-if="glyph && variant !== 'counter'" :name="glyph" :size="12" class="ui-badge__icon" />
    <span v-else-if="variant !== 'counter'" class="ui-badge__dot" aria-hidden="true" />
    <span class="ui-badge__label"><slot /></span>
  </span>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-badge {
    --_tint: var(--k-neutral-tint);
    --_text: var(--k-neutral-text);
    --_mark: var(--k-text-muted);
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-6);
    flex-shrink: 0;
    box-sizing: border-box;
    min-block-size: var(--k-h-status);
    padding-inline: var(--k-space-8);
    border: var(--k-line) solid transparent;
    border-radius: var(--k-radius-sm);
    background: var(--_tint);
    color: var(--_text);
    font-size: var(--k-text-sm);
    font-weight: var(--k-weight-medium);
    line-height: var(--k-leading-sm);
    white-space: nowrap;

    &__dot {
      flex: none;
      inline-size: var(--k-space-6);
      block-size: var(--k-space-6);
      border-radius: var(--k-radius-full);
      background: var(--_mark);
    }

    &__icon {
      color: var(--_mark);
    }

    &__label {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    &[data-variant='info'] {
      --_tint: var(--k-info-tint);
      --_text: var(--k-info-text);
      --_mark: var(--k-info);
    }

    &[data-variant='success'] {
      --_tint: var(--k-success-tint);
      --_text: var(--k-success-text);
      --_mark: var(--k-success);
    }

    &[data-variant='warning'] {
      --_tint: var(--k-warning-tint);
      --_text: var(--k-warning-text);
      --_mark: var(--k-warning-icon);
    }

    &[data-variant='danger'] {
      --_tint: var(--k-danger-tint);
      --_text: var(--k-danger-text);
      --_mark: var(--k-danger);
    }

    &[data-variant='counter'] {
      justify-content: center;
      min-block-size: var(--k-space-20);
      min-inline-size: var(--k-space-20);
      padding-inline: var(--k-space-4);
      border-radius: var(--k-radius-full);
      background: var(--k-bg-inverse);
      color: var(--k-on-inverse);
      font-variant-numeric: tabular-nums;
    }
  }
}
</style>
