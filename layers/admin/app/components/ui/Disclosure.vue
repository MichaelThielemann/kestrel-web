<script setup lang="ts">
defineProps<{ label?: string; plain?: boolean }>()
const open = defineModel<boolean>('open', { default: false })

function onToggle(event: Event) {
  if (event.currentTarget instanceof HTMLDetailsElement) open.value = event.currentTarget.open
}
</script>

<template>
  <details class="ui-disclosure" :open="open" :data-plain="plain ? '' : undefined" @toggle="onToggle">
    <summary class="ui-disclosure__toggle" :aria-label="label">
      <KestrelUiIcon name="chevron-right" :size="14" class="ui-disclosure__chevron" />
      <slot name="summary" />
    </summary>
    <div class="ui-disclosure__body">
      <slot />
    </div>
  </details>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} .ui-disclosure {
  min-inline-size: 0;

  &__toggle {
    @include mixins.focus-ring;
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
    min-block-size: var(--k-h-target-min);
    margin-inline: calc(-1 * var(--k-space-4));
    padding-inline: var(--k-space-4);
    list-style: none;
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-weight: var(--k-weight-medium);
    cursor: pointer;

    &::-webkit-details-marker {
      display: none;
    }

    @include mixins.hover {
      color: var(--k-text);
    }
  }

  &__chevron {
    flex: 0 0 auto;
    margin-inline-start: calc(-1 * var(--k-space-4));
    transition: transform var(--k-duration) var(--k-ease);

    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  }

  &[open] > summary > .ui-disclosure__chevron {
    transform: rotate(90deg);
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    margin-block-start: var(--k-space-4);
    padding: var(--k-space-6) var(--k-space-8);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-subtle);
  }

  &[data-plain] > .ui-disclosure__body {
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
  }
}
</style>
