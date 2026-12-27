<script setup lang="ts">
import { computed } from 'vue'
import { breakIdParts } from '../../utils/break-parts'
import { noticeIcon } from '../../utils/notice-icon'

const props = defineProps<{
  label: string
  value: number | string | null
  to?: string
  hint?: string
  error?: string | null
  warning?: string | null
  plain?: boolean
  mono?: boolean
  loading?: boolean
}>()

const NuxtLink = resolveComponent('NuxtLink')
const numeric = computed(() => typeof props.value === 'number')
const tag = computed(() => (props.to ? NuxtLink : 'div'))
</script>

<template>
  <li class="ui-stat">
    <component :is="tag" :to="to" class="ui-stat__body" :class="{ 'ui-stat__body--link': to }">
      <KestrelUiHeadingHelp v-if="$slots.help && !to" :name="label">
        <span class="ui-stat__label">{{ label }}</span>
        <template #help><slot name="help" /></template>
      </KestrelUiHeadingHelp>
      <span v-else class="ui-stat__label">{{ label }}</span>
      <KestrelUiIcon v-if="to" name="chevron-right" :size="16" class="ui-stat__go" />
      <span v-if="loading" class="ui-stat__value ui-stat__value--loading">
        <span class="ui-stat__skeleton" aria-hidden="true" />
      </span>
      <span
        v-else
        class="ui-stat__value"
        :class="{ 'ui-stat__value--number': numeric, 'ui-stat__value--plain': plain, 'ui-stat__value--mono': mono }"
        ><template v-if="mono && value !== null"
          ><template v-for="(part, n) in breakIdParts(String(value))" :key="n">{{ part }}<wbr /></template></template
        ><KestrelUiEmptyText v-else as="span" :value="value"
      /></span>
      <span v-if="hint" class="ui-stat__hint">{{ hint }}</span>
      <span v-if="error" class="ui-stat__error">
        <KestrelUiIcon name="circle-x" :size="14" />
        {{ error }}
      </span>
      <span v-if="warning" class="ui-stat__warning">
        <KestrelUiIcon :name="noticeIcon.warning" :size="14" />
        {{ warning }}
      </span>
    </component>
    <div v-if="$slots.beside" class="ui-stat__over">
      <span class="ui-stat__label ui-stat__ghost" :class="{ 'ui-stat__ghost--link': to }" :data-text="label" />
      <span class="ui-stat__line">
        <span class="ui-stat__value ui-stat__value--plain ui-stat__ghost" :data-text="value" />
        <span class="ui-stat__beside"><slot name="beside" /></span>
      </span>
    </div>
  </li>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-stat {
    position: relative;
    display: flex;
    flex: 1 1 max(9rem, calc(100% / var(--ui-stat-columns, 100)));
    max-inline-size: calc(100% / var(--ui-stat-columns, 1));
    min-width: 0;
    border-inline-end: var(--k-line) solid var(--k-border);
    border-block-end: var(--k-line) solid var(--k-border);

    &__body {
      position: relative;
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      min-width: 0;
      padding: var(--k-space-8) var(--k-space-12);
      color: var(--k-text);
      text-decoration: none;

      &--link {
        .ui-stat__label {
          padding-inline-end: var(--k-space-20);
        }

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

      &--number {
        letter-spacing: -0.02em;
        font-variant-numeric: tabular-nums;
      }

      &--mono {
        font-family: var(--k-font-mono);
      }

      &--loading {
        display: flex;
        align-items: center;
        min-height: var(--k-leading-xl);
      }

      &--plain {
        box-sizing: border-box;
        padding-block: calc((var(--k-leading-xl) - var(--k-leading-md)) / 2);
        min-height: var(--k-leading-xl);
        color: var(--k-text-secondary);
        font-size: var(--k-text-md);
        line-height: var(--k-leading-md);
        font-weight: var(--k-weight-regular);
        letter-spacing: normal;
      }
    }

    &__skeleton {
      inline-size: 3rem;
      block-size: var(--k-space-12);
      border-radius: var(--k-radius-sm);
      background: var(--k-bg-active);

      @media (prefers-reduced-motion: no-preference) {
        animation: ui-stat-pulse 1.2s ease-in-out infinite;
      }
    }

    &__over {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      padding: var(--k-space-8) var(--k-space-12);
      pointer-events: none;
    }

    &__ghost {
      opacity: 0;

      &::before {
        content: attr(data-text) / '';
      }

      &--link {
        padding-inline-end: var(--k-space-20);
      }
    }

    &__line {
      display: flex;
      align-items: center;
    }

    &__beside {
      pointer-events: auto;
    }

    &__go {
      position: absolute;
      inset-block-start: var(--k-space-8);
      inset-inline-end: var(--k-space-8);
      color: var(--k-text-muted);
    }

    &__error,
    &__warning {
      display: inline-flex;
      align-items: flex-start;
      gap: var(--k-space-4);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);

      .ui-icon {
        flex: 0 0 auto;
        margin-top: var(--k-space-2);
      }
    }

    &__error {
      color: var(--k-danger-text);
    }

    &__warning {
      color: var(--k-warning-text);
    }
  }
}

@keyframes ui-stat-pulse {
  50% {
    opacity: 0.45;
  }
}
</style>
