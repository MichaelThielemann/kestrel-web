<script setup lang="ts">
import type { IconName } from '../../utils/icons'

defineProps<{ icon?: IconName; title: string; description?: string }>()
</script>

<template>
  <div class="ui-empty">
    <KestrelUiIcon v-if="icon" :name="icon" :size="22" class="ui-empty__icon" />
    <p class="ui-empty__title">{{ title }}</p>
    <p v-if="description" class="ui-empty__desc">{{ description }}</p>
    <div v-if="$slots.action" class="ui-empty__action"><slot name="action" /></div>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--k-space-6);
    padding: var(--k-space-24) var(--k-space-12);
    text-align: center;
    border: var(--k-line-strong) dashed var(--k-border-strong);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-surface);
    color: var(--k-text-secondary);

    &.is-drop-target {
      border-color: var(--k-accent);
      background: var(--k-accent-tint);
      color: var(--k-text);
    }

    &__icon {
      margin-bottom: var(--k-space-4);
    }
    &__title {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      color: var(--k-text);
    }
    &__desc {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: inherit;
      max-width: 40ch;
    }
    &__action {
      margin-top: var(--k-space-6);
    }
  }
}
</style>
