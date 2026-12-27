<script setup lang="ts">
import type { IconName } from '../../utils/icons'
import { noticeIcon, type NoticeTone } from '../../utils/notice-icon'
import UiIcon from './Icon.vue'

withDefaults(
  defineProps<{
    tone: NoticeTone
    icon?: IconName
    as?: 'p' | 'span' | 'div'
    size?: 'sm' | 'md'
    toned?: boolean
  }>(),
  { icon: undefined, as: 'p', size: 'md', toned: false },
)
</script>

<template>
  <component
    :is="as"
    class="ui-note-line"
    :class="[`ui-note-line--${tone}`, { 'ui-note-line--sm': size === 'sm', 'ui-note-line--toned': toned }]"
    :data-tone="tone"
  >
    <UiIcon :name="icon ?? noticeIcon[tone]" :size="size === 'sm' ? 14 : 16" class="ui-note-line__icon" />
    <component :is="as === 'div' ? 'div' : 'span'" class="ui-note-line__text"><slot /></component>
  </component>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root-where} .ui-note-line {
  display: flex;
  align-items: flex-start;
  gap: var(--k-space-6);
  overflow-wrap: anywhere;

  &--sm {
    gap: var(--k-space-4);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }

  .ui-note-line__icon {
    flex: none;
    margin-block-start: var(--k-space-2);
    color: var(--k-text-secondary);
  }

  &--sm .ui-note-line__icon {
    margin-block-start: var(--k-line);
  }

  &.ui-note-line--success .ui-note-line__icon {
    color: var(--k-success-text);
  }

  &.ui-note-line--warning .ui-note-line__icon {
    color: var(--k-warning-icon);
  }

  &.ui-note-line--error .ui-note-line__icon {
    color: var(--k-danger-text);
  }

  &--toned.ui-note-line--info {
    color: var(--k-text-secondary);
  }
  &--toned.ui-note-line--success {
    color: var(--k-success-text);
  }
  &--toned.ui-note-line--warning {
    color: var(--k-warning-text);
  }
  &--toned.ui-note-line--error {
    color: var(--k-danger-text);
  }

  .ui-note-line__text {
    min-inline-size: 0;
  }
}
</style>
