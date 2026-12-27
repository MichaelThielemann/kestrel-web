<script setup lang="ts">
defineProps<{ name: string }>()
</script>

<template>
  <div class="ui-heading-help ui-help-pair">
    <slot />
    <KestrelUiFieldHelp v-if="$slots.help" :name="name"><slot name="help" /></KestrelUiFieldHelp>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} .ui-heading-help {
  display: flex;
}
</style>
