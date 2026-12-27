<script setup lang="ts">
import UiBadge from './Badge.vue'
import UiWarningMark from './WarningMark.vue'

defineProps<{ labels: string[]; marks?: readonly (string | undefined)[] }>()
</script>

<template>
  <ul v-if="labels.length" class="ui-value-chips">
    <li v-for="(label, at) in labels" :key="at" class="ui-value-chips__item">
      <UiBadge variant="chip">{{ label }}</UiBadge><UiWarningMark v-if="marks?.[at]" :label="marks[at]" />
    </li>
  </ul>
  <KestrelUiEmptyText v-else class="ui-value-chips ui-value-chips--empty" />
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-value-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    align-content: center;
    gap: var(--k-space-4);
    min-block-size: var(--k-h-control);
    margin: 0;
    padding: var(--k-space-2);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-subtle);
    list-style: none;
    color: var(--k-text);

    &--empty {
      padding-inline: var(--k-space-8);
    }

    &.is-warning {
      @include mixins.warning-frame;
    }
  }
  .ui-value-chips__item {
    display: flex;
    align-items: center;
    gap: var(--k-space-4);
    min-inline-size: 0;
    max-inline-size: 100%;

    > .ui-badge[data-variant='chip'] {
      padding-inline: calc(var(--k-space-8) - var(--k-line));
      border: var(--k-line) solid var(--k-border);
      background: var(--k-bg-surface);
    }
  }
}
</style>
