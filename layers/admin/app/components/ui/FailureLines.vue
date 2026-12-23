<script setup lang="ts">
withDefaults(defineProps<{ cause?: string, fix?: string, server?: string | null }>(), { cause: undefined, fix: undefined, server: null })
</script>

<template>
  <div class="ui-failure-lines">
    <span v-if="cause" class="ui-failure-lines__cause"><KestrelInlineCodeText :text="cause" /></span>
    <KestrelUiFixLine v-if="fix" :fix="fix" as="span" />
    <KestrelServerMessage v-if="server" :text="server" />
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-failure-lines {
    min-width: 0;
  }

  .ui-failure-lines__cause {
    display: block;
    color: var(--k-text);
  }
}
</style>
