<script setup lang="ts">
defineProps<{ label: string; placeholder: string; count: string }>()
const query = defineModel<string>({ required: true })
</script>

<template>
  <div class="insights-bar">
    <slot name="lead" />
    <div class="insights-bar__search">
      <KestrelUiTextInput v-model="query" :placeholder="placeholder" :aria-label="label" icon="search" slim />
    </div>
    <slot />
    <p class="insights-bar__count" role="status">{{ count }}</p>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-bar {
    @include mixins.list-bar;

    &__search {
      inline-size: 18rem;
      max-inline-size: 100%;
    }

    &__count {
      margin-inline-start: auto;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-variant-numeric: tabular-nums;
    }

    @media (max-width: 40rem) {
      &__search {
        inline-size: 100%;
      }

      &__count {
        flex: 0 0 100%;
        margin-inline-start: 0;
      }
    }
  }
}
</style>
