<script setup lang="ts">
defineProps<{ name: string; to?: string; untitled?: boolean }>()
</script>

<template>
  <NuxtLink v-if="to" class="record-name" :class="{ 'record-name--untitled': untitled }" :to="to" tabindex="-1"><slot>{{ name }}</slot></NuxtLink>
  <span v-else class="record-name" :class="{ 'record-name--untitled': untitled }"><slot>{{ name }}</slot></span>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .record-name {
    color: var(--k-text);
    font-size: var(--k-text-md);
    font-weight: var(--k-weight-medium);
    line-height: var(--k-leading-md);
    text-decoration: none;
  }

  a.record-name {
    @include mixins.hover {
      text-decoration: underline;
    }
  }

  .record-name--untitled {
    color: var(--k-text-muted);
  }
}
</style>
