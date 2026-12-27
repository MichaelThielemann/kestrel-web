<script setup lang="ts">
import { onMounted, onUpdated, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    sticky?: boolean
    plain?: boolean
    stack?: boolean
    folds?: 'sm' | 'md' | 'container'
    top?: boolean
  }>(),
  { sticky: true, plain: false, stack: false, folds: undefined, top: false },
)

const table = ref<HTMLTableElement | null>(null)

function labelCells() {
  const el = table.value
  if (!props.stack || !el) return
  const heads = Array.from(el.tHead?.rows[0]?.cells ?? [], (cell) =>
    cell.classList.contains('ui-table__col--actions') ? '' : (cell.textContent?.trim() ?? ''),
  )
  for (const body of Array.from(el.tBodies)) {
    for (const row of Array.from(body.rows)) {
      let column = 0
      for (const cell of Array.from(row.cells)) {
        const label = cell.colSpan === 1 ? heads[column] : undefined
        if (label) cell.dataset.label = label
        else delete cell.dataset.label
        column += cell.colSpan
      }
    }
  }
}

onMounted(labelCells)
onUpdated(labelCells)
</script>

<template>
  <table
    ref="table"
    class="ui-table"
    :class="[
      { 'ui-table--sticky': sticky, 'ui-table--plain': plain, 'ui-table--stack': stack, 'ui-table--top': top },
      folds && `ui-table--folds-${folds}`,
    ]"
  >
    <thead>
      <tr>
        <slot name="head" />
      </tr>
    </thead>
    <tbody>
      <slot name="body" />
    </tbody>
  </table>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

@mixin first-line {
  tbody tr > :is(th, td) {
    vertical-align: top;
  }

  tbody td.ui-table__col--select {
    padding-block-start: var(--k-space-2);
  }

  tbody td:has(> .ui-badge:only-child, > :only-child > .ui-badge:first-child) {
    padding-block-start: calc(var(--k-space-4) - var(--k-line));
  }

  tbody td.ui-table__col--actions {
    padding-block-start: var(--k-line);
  }
}

@mixin free-name {
  .ui-table__col--name {
    min-inline-size: 0;
  }
}

#{$root} :where(.ui-table:not(.ui-table--plain) tbody tr) {
  background: var(--k-bg-surface);
}

#{$root} {
  .ui-table {
    --ui-table-select-w: 2.75rem;
    --ui-table-row: calc(var(--k-h-status) + 2 * var(--k-space-4) + var(--k-line));
    --ui-table-head: calc(var(--k-h-target-min) + 2 * var(--k-space-4) + var(--k-line));

    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    color: var(--k-text);
    font-size: var(--k-text-md);
    line-height: var(--k-leading-md);
    border: 0;
    overflow: clip;

    th,
    td {
      color: inherit;
      text-align: start;
      padding: var(--k-space-4) var(--k-space-10);
      border-bottom: var(--k-line) solid var(--k-border);
      vertical-align: middle;
    }

    td > .ui-badge:only-child {
      display: flex;
      inline-size: fit-content;
    }

    thead th {
      padding: var(--k-space-6) var(--k-space-10);
      color: var(--k-text-muted);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
      background: var(--k-bg-surface);
      block-size: var(--ui-table-head);
    }

    thead th.ui-table__col--select {
      padding-block: var(--k-space-4);
    }

    td.ui-table__cell--meta {
      color: var(--k-text-muted);
    }

    tbody :is(th, td) {
      block-size: var(--ui-table-row);
    }

    :is(th, td)[data-numeric] {
      text-align: end;
      font-variant-numeric: tabular-nums;
    }

    td[data-numeric] {
      white-space: nowrap;

      > .ui-badge:only-child {
        margin-inline-start: auto;
      }
    }

    tbody tr:focus-visible {
      outline: var(--k-focus-width) solid var(--k-focus-ring);
      outline-offset: calc(-1 * var(--k-focus-width));
    }

    tbody tr:last-child > * {
      border-bottom-width: var(--ui-table-end-line, 0);
      block-size: calc(var(--ui-table-row) - var(--k-line) + var(--ui-table-end-line, 0px));
    }

    td.ui-table__cell--code {
      font-family: var(--k-font-mono);
    }

    th.ui-table__col--nowrap {
      white-space: nowrap;
    }

    td.ui-table__col--message {
      min-inline-size: 16rem;
      overflow-wrap: break-word;
    }

    td.ui-table__col--id {
      min-inline-size: 9rem;
      overflow-wrap: anywhere;
    }

    &--sticky thead th {
      position: sticky;
      top: var(--ui-table-sticky-top, 0);
      z-index: 2;
    }

    &--sticky thead th.ui-table__col--select,
    &--sticky thead th.ui-table__col--actions {
      z-index: 3;
    }

    tbody tr {
      @include mixins.row-hover;
    }

    &--plain {
      --ui-table-row: auto;
      --ui-table-head: auto;

      th,
      td {
        padding: var(--k-space-4) var(--k-space-6);
      }

      &:not(.ui-table--sticky) thead th {
        background: transparent;
      }

      tbody tr {
        @include mixins.hover {
          --ui-button-hover: initial;
          background: transparent;
        }
      }
    }

    &__row--muted td {
      color: var(--k-text-secondary);
    }

    &:not(.ui-table--stack) .ui-table__row--marked {
      @include mixins.selected-row;
    }

    &__col--select,
    &__col--actions {
      position: sticky;
      z-index: 1;
      width: 1%;
      white-space: nowrap;
      background: inherit;
    }
    &__col--select {
      left: 0;
      width: var(--ui-table-select-w);

      > .ui-checkbox-target {
        display: grid;
        width: fit-content;
      }
    }
    &__col--actions {
      left: var(--ui-table-select-w);
    }

    &__col--name {
      min-inline-size: 8rem;
    }

    &__actions {
      display: inline-flex;
      align-items: center;
      gap: var(--k-space-2);
    }

    &__action-gap {
      opacity: 0;
      pointer-events: none;
    }

    &__vh {
      @include mixins.sr-only;
    }
  }

  @media (min-width: 40.0625rem) {
    .ui-table--stack .ui-table__row--marked {
      @include mixins.selected-row;
    }

    .ui-table--top {
      @include first-line;
    }
  }

  @media (max-width: 48rem) {
    .ui-table--folds-md {
      @include first-line;
      @include free-name;
    }
  }

  @container (max-width: 48rem) {
    .ui-table--folds-container {
      @include first-line;
    }
  }

  @container (max-width: 40rem) {
    .ui-table--folds-container {
      @include free-name;
    }
  }

  @media (max-width: 40rem) {
    .ui-table--folds-sm {
      @include first-line;
      @include free-name;
    }

    .ui-table--stack {
      --ui-table-row: auto;
      display: block;
      border: 0;
      border-radius: 0;
      overflow: visible;

      thead {
        @include mixins.sr-only;
      }

      tbody {
        display: flex;
        flex-direction: column;
        gap: var(--k-space-8);
      }

      tbody tr {
        display: block;
        padding: var(--k-space-6) var(--k-space-10);
        border: var(--k-line) solid var(--k-border-strong);
        border-radius: var(--k-radius-md);
        background: var(--k-bg-surface);
      }

      tbody tr.ui-table__row--marked {
        @include mixins.selected-accent;
      }

      &.ui-table :is(th, td)[data-numeric] {
        text-align: start;

        > .ui-badge:only-child {
          margin-inline-start: 0;
        }
      }

      tbody th {
        display: block;
        padding: var(--k-space-4) 0;
        overflow-wrap: anywhere;
      }

      &.ui-table tbody tr > :is(th, td:not(:last-child)) {
        border-bottom: var(--k-line) solid var(--k-border);
      }

      tbody td {
        display: flex;
        align-items: baseline;
        gap: var(--k-space-4) var(--k-space-8);
        padding: var(--k-space-4) 0;
        border-bottom: var(--k-line) solid var(--k-border);
        min-width: 0;
        text-align: start;
        white-space: normal;
        overflow-wrap: anywhere;

        > * {
          min-width: 0;
        }

        &:last-child {
          border-bottom: 0;
        }

        &.ui-table__col--select,
        &.ui-table__col--actions {
          position: static;
          width: auto;
          background: transparent;
        }

        &::before {
          flex: 0 0 40%;
          min-inline-size: 0;
          content: attr(data-label);
          white-space: normal;
          color: var(--k-text-muted);
          font-family: var(--k-font);
          font-size: var(--k-text-sm);
          line-height: var(--k-leading-sm);
          font-weight: var(--k-weight-semibold);
        }

        &:not([data-label]) {
          display: block;

          &::before {
            content: none;
          }
        }

        &.ui-table__col--actions {
          display: flex;
          justify-content: flex-end;
        }
      }
    }
  }
}
</style>
