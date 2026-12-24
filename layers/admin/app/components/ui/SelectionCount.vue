<template>
  <p class="ui-selection-count"><slot /></p>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root-where} .ui-selection-count {
  min-inline-size: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  font-weight: var(--k-weight-medium);
  overflow-wrap: anywhere;
}
</style>
