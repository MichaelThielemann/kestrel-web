<script lang="ts">
import { computed, ref } from 'vue'
import type { IconName } from '../../utils/icons'
import { noticeIcon, type NoticeTone } from '../../utils/notice-icon'
import { useOverflowing } from '../../composables/useOverflowing'

export type BadgeProps = {
  icon?: IconName
  dot?: boolean
  wrap?: boolean
  wordless?: boolean
  evenMark?: boolean
} & (
  | { variant: 'counter'; tone?: 'accent' | 'danger' | 'warning'; size?: 'sm'; tinted?: never; dashed?: never }
  | {
      variant: 'outline'
      tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'strong'
      size?: never
      tinted?: boolean
      dashed?: boolean
    }
  | {
      variant?: 'muted' | 'info' | 'success' | 'warning' | 'danger' | 'chip'
      tone?: never
      size?: never
      tinted?: never
      dashed?: never
    }
)
</script>

<script setup lang="ts">
const props = withDefaults(defineProps<BadgeProps>(), {
  tone: undefined,
  size: undefined,
  icon: undefined,
  dot: false,
  wrap: false,
  wordless: false,
  evenMark: false,
  tinted: false,
  dashed: false,
})

const shape = computed(() => props.variant ?? 'muted')
const tones: Partial<Record<NonNullable<typeof props.variant>, NoticeTone>> = {
  info: 'info',
  success: 'success',
  warning: 'warning',
  danger: 'error',
}
const dotTone = computed(() => {
  const tone = tones[shape.value]
  return tone === 'error' ? 'danger' : (tone ?? 'neutral')
})
const shownTone = computed(() => {
  if (shape.value === 'counter') return props.tone ?? 'danger'
  return shape.value === 'outline' ? (props.tone ?? 'neutral') : undefined
})
const marked = computed(() => shape.value !== 'counter' && shape.value !== 'chip' && shape.value !== 'outline')
const glyph = computed<IconName | undefined>(() => {
  if (props.dot || !marked.value) return undefined
  const tone = tones[shape.value]
  if (tone === undefined || props.icon) return props.icon
  return tone === 'success' ? 'check' : noticeIcon[tone]
})

const labelEl = ref<HTMLElement | null>(null)
const overflowing = useOverflowing(labelEl)
const clipped = computed(() => overflowing.value && !props.wordless)
</script>

<template>
  <span
    class="ui-badge"
    :class="{ 'ui-badge--wrap': wrap, 'ui-badge--wordless': wordless, 'ui-badge--even-mark': evenMark }"
    :data-variant="shape"
    :data-tone="shownTone"
    :data-size="size"
    :data-tinted="tinted || undefined"
    :data-dashed="dashed || undefined"
  >
    <KestrelUiIcon v-if="glyph" :name="glyph" :size="12" class="ui-badge__icon" />
    <KestrelUiStatusDot v-else-if="marked" :tone="dotTone" class="ui-badge__dot" />
    <KestrelUiTooltip :disabled="!clipped" touch>
      <span ref="labelEl" class="ui-badge__label" :tabindex="clipped ? 0 : undefined"><slot /></span>
      <template #content><slot /></template>
    </KestrelUiTooltip>
  </span>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;
@use '../../assets/scss/mixins';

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
    border: var(--k-line) solid var(--ui-badge-edge, transparent);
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
      overflow-wrap: break-word;
    }

    &--wordless {
      gap: 0;

      .ui-badge__label {
        @include mixins.sr-only;
      }
    }

    &__icon {
      color: var(--_mark);
    }

    &--even-mark > .ui-badge__dot {
      margin-inline: calc((var(--k-space-12) - var(--k-space-6)) / 2);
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

    &[data-variant='outline'] {
      --_tint: transparent;
      --_text: var(--k-text);
      min-block-size: 0;
      padding-inline: var(--k-space-4);
      border-color: var(--k-border);
      font-weight: var(--k-weight-regular);

      &[data-tone='accent'] {
        --_text: var(--k-accent);
        border-color: var(--k-accent);
      }

      &[data-tone='success'] {
        --_text: var(--k-success-text);
        border-color: var(--k-success);
      }

      &[data-tone='warning'] {
        --_text: var(--k-warning-text);
        border-color: var(--k-warning-icon);
      }

      &[data-tone='danger'] {
        --_text: var(--k-danger-text);
        border-color: var(--k-danger);
      }

      &[data-tone='strong'] {
        --_text: var(--k-text-secondary);
        padding-inline: var(--k-space-6);
        border-color: var(--k-border-strong);
        font-weight: var(--k-weight-semibold);
      }

      &[data-tinted] {
        --_text: var(--k-text);
        background: var(--k-accent-tint);
      }

      &[data-dashed] {
        border-style: dashed;
      }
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

      &[data-tone='warning'] {
        background: var(--k-warning-tint);
        color: var(--k-warning-text);
      }

      &[data-size='sm'] {
        min-block-size: var(--k-space-16);
        min-inline-size: var(--k-space-16);
        line-height: 1;
      }
    }
  }
}
</style>
