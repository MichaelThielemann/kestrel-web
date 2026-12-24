<template>
  <div class="ui-control-row"><slot /></div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-control-row {
    @include mixins.control-line;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--k-space-8);
  }
}
</style>
