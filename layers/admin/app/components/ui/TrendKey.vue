<script setup lang="ts">
defineProps<{ kind: 'gap' | 'bound' | 'limit' }>()
</script>

<template>
  <p class="ui-trend-key">
    <span class="ui-trend-key__swatch" :data-kind="kind" aria-hidden="true" /><span><slot /></span>
  </p>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-trend-key {
    display: flex;
    align-items: flex-start;
    gap: var(--k-space-6);
    margin: 0;
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);

    &__swatch {
      flex: none;
      inline-size: 24px;
      block-size: var(--k-leading-sm);

      &[data-kind='gap'] {
        @include mixins.missing-stretch;
      }

      &[data-kind='bound'] {
        block-size: calc(var(--k-leading-sm) / 2);
        border-block-end: var(--k-line) dashed var(--k-text-secondary);
      }

      &[data-kind='limit'] {
        block-size: calc(var(--k-leading-sm) / 2);
        border-block-end: var(--k-line) solid var(--k-text-secondary);
      }
    }
  }
}
</style>
