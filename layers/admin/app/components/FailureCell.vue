<script setup lang="ts">
import type { WordedFailure } from '../utils/reason-text'

defineProps<{ failure: WordedFailure }>()
</script>

<template>
  <span v-if="failure.cause" class="failure-cell__cause"><KestrelInlineCodeText :text="failure.cause" /></span>
  <KestrelUiFixLine v-if="failure.fix" :fix="failure.fix" as="span" />
  <span v-if="failure.error" class="failure-cell__error">{{ failure.error }}</span>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .failure-cell__cause,
  .failure-cell__error {
    display: block;
  }
}
</style>
