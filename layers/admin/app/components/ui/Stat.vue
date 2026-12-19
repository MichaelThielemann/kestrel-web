<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  label: string
  value: number | string | null
  to?: string
  hint?: string
  error?: string | null
  plain?: boolean
}>()

const NuxtLink = resolveComponent('NuxtLink')
const tag = computed(() => (props.to ? NuxtLink : 'div'))
</script>

<template>
  <li class="ui-stat">
    <component :is="tag" :to="to" class="ui-stat__body" :class="{ 'ui-stat__body--link': to }">
      <span class="ui-stat__label">{{ label }}</span>
      <span class="ui-stat__value" :class="{ 'ui-stat__value--plain': plain }">{{ value ?? '—' }}</span>
      <span v-if="hint" class="ui-stat__hint">{{ hint }}</span>
      <span v-if="error" class="ui-stat__error" role="alert">
        <KestrelUiIcon name="circle-x" :size="14" />
        {{ error }}
      </span>
    </component>
  </li>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-stat {
    display: flex;
    flex: 1 1 9rem;
    min-width: 0;
    border-inline-end: var(--k-line) solid var(--k-border);
    border-block-end: var(--k-line) solid var(--k-border);

    &__body {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      min-width: 0;
      padding: var(--k-space-8) var(--k-space-12);
      color: var(--k-text);
      text-decoration: none;

      &--link {
        @include mixins.hover {
          background: var(--k-bg-subtle);
        }

        &:active {
          background: var(--k-bg-active);
        }

        &:focus-visible {
          outline: var(--k-focus-width) solid var(--k-focus-ring);
          outline-offset: calc(-1 * var(--k-focus-width));
        }
      }
    }

    &__label,
    &__hint {
      overflow-wrap: anywhere;
      color: var(--k-text-muted);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__value {
      overflow-wrap: anywhere;
      font-size: var(--k-text-xl);
      line-height: var(--k-leading-xl);
      font-weight: var(--k-weight-semibold);
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;

      &--plain {
        display: flex;
        align-items: center;
        min-height: var(--k-leading-xl);
        color: var(--k-text-secondary);
        font-size: var(--k-text-md);
        line-height: var(--k-leading-md);
        font-weight: var(--k-weight-regular);
        letter-spacing: normal;
      }
    }

    &__error {
      display: inline-flex;
      align-items: flex-start;
      gap: var(--k-space-4);
      color: var(--k-danger-text);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);

      .ui-icon {
        flex: 0 0 auto;
        margin-top: var(--k-space-2);
      }
    }
  }
}
</style>
