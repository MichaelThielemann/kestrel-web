<script setup lang="ts">
defineProps<{ plain?: boolean }>()
</script>

<template>
  <code class="ui-code" :data-plain="plain ? '' : undefined"><slot /></code>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root-where} .ui-code {
  font-family: var(--k-font-mono);
  overflow-wrap: break-word;

  &[data-plain] {
    overflow-wrap: anywhere;
  }

  &:not([data-plain]) {
    padding: 0 var(--k-space-2);
    border-radius: var(--k-radius-sm);
    background: color-mix(in srgb, currentColor 8%, transparent);
    color: var(--k-text);
  }
}
</style>
