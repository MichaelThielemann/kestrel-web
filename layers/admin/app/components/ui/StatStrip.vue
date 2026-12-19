<script setup lang="ts">
defineProps<{ label?: string, busy?: boolean, busyLabel?: string }>()
</script>

<template>
  <div class="ui-stat-strip">
    <p v-if="busy && busyLabel" class="ui-stat-strip__busy" role="status">{{ busyLabel }}</p>
    <ul class="ui-stat-strip__list" :aria-label="label" :aria-busy="busy ? 'true' : undefined">
      <slot />
    </ul>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/mixins';
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-stat-strip {
    flex: 0 0 auto;
    overflow: hidden;
    background: var(--k-bg-surface);

    &__busy {
      @include mixins.sr-only;
    }

    &__list {
      display: flex;
      flex-wrap: wrap;
      margin: 0 -1px 0 0;
      padding: 0;
      list-style: none;
    }
  }
}
</style>
