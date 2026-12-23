<script setup lang="ts">
defineProps<{ ordered?: boolean }>()
</script>

<template>
  <component :is="ordered ? 'ol' : 'ul'" class="ui-row-list" role="list">
    <slot />
  </component>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root-where} .ui-row-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

#{$root-where} .ui-row-list > li + li {
  border-block-start: var(--k-line) solid var(--k-border);
}
</style>
