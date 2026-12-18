<template>
  <kbd class="ui-kbd"><slot /></kbd>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-kbd {
    display: inline-block;
    padding: 0 var(--k-space-4);
    border: var(--k-line) solid currentcolor;
    border-radius: var(--k-radius-sm);
    font-family: var(--k-font-mono);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
    font-weight: var(--k-weight-medium);
    white-space: nowrap;
  }
}
</style>
