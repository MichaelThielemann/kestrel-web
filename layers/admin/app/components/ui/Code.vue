<script setup lang="ts">
defineProps<{ plain?: boolean }>()
</script>

<template>
  <code class="ui-code" :data-plain="plain ? '' : undefined"><slot /></code>
</template>

<style lang="scss">
@use '../../assets/scss/code';
@use '../../assets/scss/scope' as *;

#{$root-where} .ui-code {
  font-family: var(--k-font-mono);
  font-weight: var(--k-weight-regular);
  min-inline-size: 0;
  overflow-wrap: break-word;
  hyphens: manual;

  &[data-plain] {
    overflow-wrap: anywhere;
  }

  &:not([data-plain]) {
    @include code.code-surface;
    color: var(--k-text);
  }
}
</style>
