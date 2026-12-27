<script setup lang="ts">
defineProps<{ values?: 'end'; labels?: 'secondary'; layout?: 'columns' }>()
</script>

<template>
  <dl class="ui-fact-list" :data-values="values" :data-labels="labels" :data-layout="layout">
    <slot />
  </dl>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root-where} .ui-fact-list {
  display: grid;
  align-self: stretch;
  grid-template-columns: fit-content(60%) minmax(0, 1fr);
  gap: var(--k-space-4) var(--k-space-8);
  min-inline-size: 0;
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);

  > div {
    display: contents;
  }

  dt {
    color: var(--k-text-muted);
    font-weight: var(--k-weight-regular);
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  &[data-labels='secondary'] dt {
    color: var(--k-text-secondary);
  }

  dd {
    min-inline-size: 0;
    margin: 0;
    font-weight: var(--k-weight-medium);
    overflow-wrap: anywhere;
  }

  &[data-layout='columns'] {
    grid-template-columns: repeat(auto-fill, min(14rem, 100%));
    justify-content: start;
    gap: var(--k-space-12);

    > div {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
      min-inline-size: 0;
    }
  }

  &[data-values='end'] dd {
    overflow: hidden;
    text-align: end;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
