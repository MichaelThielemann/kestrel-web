<script setup lang="ts">
defineProps<{ inline?: boolean }>()
</script>

<template>
  <span class="ui-dot-list" :class="{ 'ui-dot-list--inline': inline }"
    ><span class="ui-dot-list__row"><slot /></span
  ></span>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-dot-list {
    display: inline-block;
    max-inline-size: 100%;
    clip-path: inset(
      calc(-1 * var(--k-space-8)) calc(-1 * var(--k-space-8)) calc(-1 * var(--k-space-8)) calc(-1 * var(--k-space-4))
    );
  }

  .ui-dot-list__row {
    display: flex;
    flex-wrap: wrap;
    margin-inline-start: calc(-1 * var(--k-space-12));

    > * {
      position: relative;
      padding-inline-start: var(--k-space-12);

      &::before {
        content: '·' / '';
        position: absolute;
        inset-inline-start: 0;
        inline-size: var(--k-space-12);
        text-align: center;
      }
    }
  }

  .ui-dot-list--inline,
  .ui-dot-list--inline .ui-dot-list__row {
    display: inline;
    margin: 0;
    clip-path: none;
  }

  .ui-dot-list--inline .ui-dot-list__row > :first-child {
    padding: 0;

    &::before {
      content: none;
    }
  }
}
</style>
