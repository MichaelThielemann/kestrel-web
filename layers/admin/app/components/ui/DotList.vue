<template>
  <span class="ui-dot-list"><span class="ui-dot-list__row"><slot /></span></span>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-dot-list {
    display: inline-block;
    max-inline-size: 100%;
    clip-path: inset(calc(-1 * var(--k-space-6)) calc(-1 * var(--k-space-6)) calc(-1 * var(--k-space-6)) calc(-1 * var(--k-space-4)));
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

  .admin-bar__context--end {
    .ui-dot-list,
    .ui-dot-list__row {
      display: inline;
      margin: 0;
      clip-path: none;
    }

    .ui-dot-list__row > :first-child {
      padding: 0;

      &::before {
        content: none;
      }
    }
  }
}
</style>
