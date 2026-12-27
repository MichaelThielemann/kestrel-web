<script setup lang="ts">
import { ref, useId } from 'vue'

withDefaults(
  defineProps<{
    title: string
    flush?: boolean
    fill?: boolean
  }>(),
  { flush: false, fill: false },
)

const headingId = useId()
const title_ = ref<HTMLElement | null>(null)

function focusTitle(): void {
  title_.value?.focus()
}
defineExpose({ focusTitle })
</script>

<template>
  <section class="ui-panel" :class="{ 'ui-panel--fill': fill }" :aria-labelledby="headingId">
    <header class="ui-panel__head">
      <KestrelUiHeadingHelp v-if="$slots.help" :name="title">
        <h2 :id="headingId" ref="title_" class="ui-panel__title" tabindex="-1">{{ title }}</h2>
        <template #help><slot name="help" /></template>
      </KestrelUiHeadingHelp>
      <h2 v-else :id="headingId" ref="title_" class="ui-panel__title" tabindex="-1">{{ title }}</h2>
      <div v-if="$slots.status || $slots.actions" class="ui-panel__aside">
        <slot name="status" />
        <slot name="actions" />
      </div>
    </header>
    <div v-if="$slots.default" class="ui-panel__body" :class="{ 'ui-panel__body--flush': flush }">
      <slot />
    </div>
  </section>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-panel {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
    min-block-size: 0;
    border-block-end: var(--k-line) solid var(--k-border);

    &--fill {
      flex: 1 1 auto;
    }

    &__head {
      @include mixins.bar-height(var(--k-space-6), $line: false);
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      flex: 0 0 auto;
      gap: var(--k-space-6) var(--k-space-8);
      padding-inline: var(--k-space-12);
    }

    &__title {
      margin: 0;
      min-inline-size: 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
      color: var(--k-text);

      &:focus {
        outline: var(--k-focus-width) solid var(--k-focus-ring);
        outline-offset: var(--k-focus-offset);
      }
    }

    &__aside {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--k-space-6) var(--k-space-8);
      margin-inline-start: auto;
      min-inline-size: 0;

      @media (max-width: 40rem) {
        justify-content: flex-start;
        margin-inline-start: 0;
        inline-size: 100%;
      }

      > .ui-btngroup {
        margin-block: calc(-1 * var(--k-space-2));
      }
    }

    &__body {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
      min-block-size: 0;
      padding: var(--k-space-8) var(--k-space-12);
      border-block-start: var(--k-line) solid var(--k-border);
      --ui-table-end-line: 0px;

      &:empty {
        display: none;
      }

      &--flush {
        gap: 0;
        padding: 0;

        .ui-table {
          border: 0;
          border-radius: 0;
        }

        .ui-table:not(.ui-table--stack) {
          th:first-child,
          td:first-child {
            padding-inline-start: var(--k-space-12);
          }

          th:last-child,
          td:last-child {
            padding-inline-end: var(--k-space-12);
          }
        }

        @media (min-width: 40.0625rem) {
          .ui-table--stack {
            th:first-child,
            td:first-child {
              padding-inline-start: var(--k-space-12);
            }

            th:last-child,
            td:last-child {
              padding-inline-end: var(--k-space-12);
            }
          }
        }

        .ui-table-scroll > .ui-table-scroll__hint {
          padding: var(--k-space-4) var(--k-space-12) 0;
        }

        .ui-empty {
          margin: var(--k-space-8) var(--k-space-12);
        }

        > .ui-alert--band:last-child,
        > .ui-stat-strip:last-child .ui-stat-strip__list {
          margin-block-end: calc(-1 * var(--k-line));
        }

        @media (max-width: 40rem) {
          .ui-table--stack tbody {
            padding: var(--k-space-8) var(--k-space-12);
          }
        }
      }
    }

    &--fill > .ui-panel__body {
      flex: 1 1 auto;
      --ui-table-end-line: var(--k-line);
    }
  }
}
</style>
