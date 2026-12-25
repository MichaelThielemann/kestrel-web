<script setup lang="ts">
import { ref } from 'vue'
import type { IconName } from '../../utils/icons'

defineProps<{ icon?: IconName; title: string; description?: string; illustration?: boolean }>()

const heading = ref<HTMLElement | null>(null)
defineExpose({ focusTitle: () => heading.value?.focus() })
</script>

<template>
  <div class="ui-empty" :class="{ 'ui-empty--page': illustration }">
    <div class="ui-empty__body">
      <KestrelUiIcon v-if="icon && !illustration" :name="icon" :size="22" class="ui-empty__icon" />
      <p ref="heading" class="ui-empty__title" tabindex="-1">{{ title }}</p>
      <p v-if="description" class="ui-empty__desc">{{ description }}</p>
      <div v-if="$slots.action" class="ui-empty__action"><slot name="action" /></div>
    </div>
    <div v-if="illustration" class="ui-empty__art" aria-hidden="true"><KestrelUiMarkIllustration /></div>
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
    padding: calc(var(--k-space-12) + var(--k-space-2)) var(--k-space-10);
    text-align: center;
    text-wrap: balance;
    border: var(--k-line-strong) dashed var(--k-border-strong);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-surface);
    color: var(--k-text-secondary);

    &.is-drop-target {
      border-color: var(--k-accent);
      background: var(--k-accent-tint);
      color: var(--k-text);
    }

    &__body {
      display: flex;
      flex-direction: column;
      align-items: inherit;
      gap: var(--k-space-8);
    }
    &__title {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }
    &__desc {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      color: inherit;
      max-width: 40ch;
    }
    &--page {
      container-type: inline-size;
      position: relative;
      align-items: stretch;
      justify-content: flex-start;
      box-sizing: border-box;
      min-block-size: max(100%, min(28rem, 55vh));
      padding: var(--k-space-24) var(--k-space-20);
      overflow: hidden;
      border: 0;
      background: transparent;
      text-align: start;
      text-wrap: wrap;

      .ui-empty__body {
        position: relative;
        z-index: 1;
        align-items: flex-start;
        gap: var(--k-space-8);
        max-inline-size: 22rem;
      }
      .ui-empty__title {
        font-size: var(--k-text-lg);
        line-height: var(--k-leading-lg);
        font-weight: var(--k-weight-semibold);
        color: var(--k-text);
      }
      .ui-empty__desc {
        font-size: var(--k-text-md);
        line-height: var(--k-leading-md);
        color: var(--k-text-secondary);
      }
      .ui-empty__action {
        display: flex;
        flex-wrap: wrap;
        gap: var(--k-space-8);
      }
      .ui-empty__art {
        position: relative;
        flex: none;
        block-size: 11rem;
        margin-block-start: auto;
        margin-inline: calc(-1 * var(--k-space-20));
        margin-block-end: calc(-1 * var(--k-space-24));
        overflow: hidden;
        pointer-events: none;

        > .ui-art {
          position: absolute;
          inset-inline-end: -4rem;
          inset-block-end: -8rem;
          inline-size: 18rem;
        }
      }
    }
  }

  @container (min-width: 40rem) {
    .ui-empty--page .ui-empty__art {
      position: absolute;
      inset-block: 0;
      inset-inline-end: 0;
      inline-size: 24rem;
      block-size: auto;
      margin: 0;

      > .ui-art {
        inset-inline-end: -7.375rem;
        inset-block-end: -9.375rem;
        inline-size: 26.875rem;
      }
    }
  }
}
</style>
