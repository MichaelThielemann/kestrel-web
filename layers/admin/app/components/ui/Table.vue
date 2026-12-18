<script setup lang="ts">
withDefaults(defineProps<{ sticky?: boolean; plain?: boolean }>(), { sticky: true, plain: false })
</script>

<template>
  <table class="ui-table" :class="{ 'ui-table--sticky': sticky, 'ui-table--plain': plain }">
    <thead><tr><slot name="head" /></tr></thead>
    <tbody><slot name="body" /></tbody>
  </table>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-table {
    --ui-table-select-w: 2.75rem;

    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    border: var(--k-line) solid var(--k-border-strong);
    border-radius: var(--k-radius-md);
    overflow: hidden;

    th,
    td {
      color: inherit;
      text-align: start;
      padding: var(--k-space-4) var(--k-space-10);
      border-bottom: var(--k-line) solid var(--k-border);
      vertical-align: top;
    }

    thead th {
      padding: var(--k-space-6) var(--k-space-10);
      color: var(--k-text-muted);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
      background: var(--k-bg-canvas);
    }

    td[data-numeric] {
      text-align: end;
      font-variant-numeric: tabular-nums;
    }

    tbody tr:focus-visible {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: calc(-1 * var(--k-focus-width));
    }

    tbody tr:last-child td {
      border-bottom: 0;
    }

    &--sticky thead th {
      position: sticky;
      top: 0;
      z-index: 2;
    }

    &--sticky thead th.ui-table__col--select,
    &--sticky thead th.ui-table__col--actions {
      z-index: 3;
    }

    tbody tr {
      @include mixins.hover {
        background: var(--k-bg-subtle);
      }
    }

    &--plain {
      border: 0;
      border-radius: 0;

      th,
      td {
        padding: var(--k-space-4) var(--k-space-6);
      }

      thead th {
        background: transparent;
      }

      tbody tr {
        @include mixins.hover {
          background: transparent;
        }
      }
    }

    &__row--muted td {
      color: var(--k-text-secondary);
      font-style: italic;
    }

    &__col--select,
    &__col--actions {
      position: sticky;
      z-index: 1;
      width: 1%;
      white-space: nowrap;
      vertical-align: middle;
      background: var(--k-bg-canvas);
    }
    &__col--select {
      left: 0;
      width: var(--ui-table-select-w);
    }
    &__col--actions {
      left: var(--ui-table-select-w);
    }

    &__actions {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-4);
    }

    &__action-gap {
      opacity: 0;
      pointer-events: none;
    }

    &__vh {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
  }
}
</style>
