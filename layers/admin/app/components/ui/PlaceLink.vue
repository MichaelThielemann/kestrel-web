<script setup lang="ts">
const emit = defineEmits<{ go: [] }>()
</script>

<template>
  <a href="#" class="ui-place-link" @click.prevent="emit('go')"><slot /></a>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root-where} .ui-place-link {
  color: var(--k-accent);
  text-decoration: underline;
}

#{$root} .ui-place-link:hover {
  color: var(--k-accent-hover);
}
</style>
