<script setup lang="ts">
withDefaults(defineProps<{ as?: 'div' | 'span', cause?: string, fix?: string, server?: string | null, serverLabel?: string }>(), { as: 'div', cause: undefined, fix: undefined, server: null, serverLabel: undefined })
</script>

<template>
  <component :is="as" class="ui-failure-lines">
    <span v-if="cause" class="ui-failure-lines__cause"><KestrelInlineCodeText :text="cause" /></span>
    <KestrelUiFixLine v-if="fix" :fix="fix" as="span" />
    <KestrelServerMessage v-if="server" :text="server" :label="serverLabel" />
  </component>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-failure-lines {
    display: block;
    min-width: 0;
  }

  .ui-failure-lines__cause {
    display: block;
    color: var(--k-text);
  }
}
</style>
