<script setup lang="ts">
defineProps<{ ordered?: boolean; plain?: boolean }>()
</script>

<template>
  <component :is="ordered ? 'ol' : 'ul'" class="ui-row-list" :class="{ 'ui-row-list--plain': plain }" role="list">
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

#{$root-where} .ui-row-list:not(.ui-row-list--plain) > li + li {
  border-block-start: var(--k-line) solid var(--k-border);
}
</style>
