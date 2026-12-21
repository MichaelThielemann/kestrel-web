<script setup lang="ts">
import { computed, ref } from 'vue'
import type { IconName } from '../../utils/icons'
import { noticeIcon, type NoticeTone } from '../../utils/notice-icon'
import { useOverflowing } from '../../composables/useOverflowing'

const props = withDefaults(
  defineProps<{
    variant?: 'muted' | 'info' | 'success' | 'warning' | 'danger' | 'counter' | 'chip'
    tone?: 'danger' | 'accent'
    icon?: IconName
    dot?: boolean
    wrap?: boolean
  }>(),
  { variant: 'muted', tone: 'danger', icon: undefined, dot: false, wrap: false },
)

const tones: Partial<Record<NonNullable<typeof props.variant>, NoticeTone>> = { info: 'info', success: 'success', warning: 'warning', danger: 'error' }
const glyph = computed<IconName | undefined>(() => {
  if (props.dot) return undefined
  const tone = tones[props.variant]
  return props.icon ?? (tone === undefined ? undefined : noticeIcon[tone])
})

const labelEl = ref<HTMLElement | null>(null)
const clipped = useOverflowing(labelEl)
</script>

<template>
  <span class="ui-badge" :class="{ 'ui-badge--wrap': wrap }" :data-variant="variant" :data-tone="variant === 'counter' ? tone : undefined">
    <KestrelUiIcon v-if="glyph && variant !== 'counter'" :name="glyph" :size="12" class="ui-badge__icon" />
    <span v-else-if="variant !== 'counter' && variant !== 'chip'" class="ui-badge__dot" aria-hidden="true" />
    <KestrelUiTooltip :disabled="!clipped" touch>
      <span ref="labelEl" class="ui-badge__label" :tabindex="clipped ? 0 : undefined"><slot /></span>
      <template #content><slot /></template>
    </KestrelUiTooltip>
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

    &--wrap {
      flex-shrink: 1;
      min-inline-size: 0;
      max-inline-size: 100%;
      white-space: normal;
    }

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

    &[data-variant='chip'] {
      flex-shrink: 1;
      min-inline-size: 0;
      max-inline-size: 100%;
      min-block-size: var(--k-h-target-min);
      padding-inline: var(--k-space-8);
      border: 0;
      background: var(--k-bg-subtle);
      color: var(--k-text);
      font-size: var(--k-text-md);
      font-weight: var(--k-weight-regular);
      line-height: var(--k-leading-md);
    }

    &[data-variant='counter'] {
      justify-content: center;
      min-block-size: var(--k-space-20);
      min-inline-size: var(--k-space-20);
      padding-inline: var(--k-space-4);
      border-radius: var(--k-radius-full);
      background: var(--k-danger-tint);
      color: var(--k-danger-text);
      font-variant-numeric: tabular-nums;

      &[data-tone='accent'] {
        background: var(--k-accent-tint);
        color: var(--k-info-text);
      }
    }
  }
}
</style>
