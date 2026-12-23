<script setup lang="ts">
import type { WordedFailure } from '../utils/reason-text'

defineProps<{ failure: WordedFailure }>()
</script>

<template>
  <div class="failure-cell">
    <span class="failure-cell__cause"><KestrelInlineCodeText :text="failure.cause" /></span>
    <KestrelUiFixLine v-if="failure.fix" :fix="failure.fix" as="span" />
    <KestrelServerMessage v-if="failure.server" :text="failure.server" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .failure-cell {
    min-width: 0;
  }

  .failure-cell__cause {
    display: block;
  }
}
</style>
