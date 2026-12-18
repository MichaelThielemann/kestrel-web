<script setup lang="ts">
import type { IconName } from '../../utils/icons'

defineProps<{ icon?: IconName; title: string; description?: string }>()
</script>

<template>
  <div class="ui-empty">
    <KestrelUiIcon v-if="icon" :name="icon" size="1.5rem" class="ui-empty__icon" />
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
    padding: calc(var(--k-space-16) * 2) var(--k-space-10);
    text-align: center;
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-lg);
    background: var(--k-bg-surface);

    &__icon {
      margin-bottom: var(--k-space-4);
      color: var(--k-text-muted);
    }
    &__title {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-medium);
      color: var(--k-text);
    }
    &__desc {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
      max-width: 40ch;
    }
    &__action {
      margin-top: var(--k-space-6);
    }
  }
}
</style>
