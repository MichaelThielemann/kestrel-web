<script setup lang="ts">
defineProps<{ reason?: string }>()
</script>

<template>
  <KestrelUiTooltip touch :disabled="!reason">
    <span class="ui-disabled-hint" :tabindex="reason ? 0 : undefined"><slot /></span>
    <template #content>{{ reason }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-disabled-hint {
    display: inline-flex;

    > * {
      flex-grow: 1;
    }

    > :disabled {
      pointer-events: none;
    }
  }
}
</style>
