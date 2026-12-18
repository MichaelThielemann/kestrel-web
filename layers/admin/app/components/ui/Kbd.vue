<template>
  <kbd class="ui-kbd"><slot /></kbd>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-kbd {
    padding: 0 var(--k-space-4);
    border: 1px solid var(--k-border);
    border-radius: var(--k-radius-sm);
    font-family: inherit;
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }
}
</style>
