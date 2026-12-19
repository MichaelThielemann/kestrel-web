<script setup lang="ts">
import { computed } from 'vue'
import { messageOf, technicalOf, type DisplayText } from '../../utils/display-text'

const props = withDefaults(defineProps<{ text?: DisplayText | null; copyId?: boolean }>(), { text: null, copyId: true })

const message = computed(() => (props.text ? messageOf(props.text) : ''))
const technical = computed(() => (props.text ? technicalOf(props.text) : []))
</script>

<template>
  <span class="ui-message-lines">
    <span class="ui-message-lines__message">{{ message }}</span>
    <span v-if="technical.length" class="ui-message-lines__technical">
      <template v-for="(part, i) in technical" :key="i">
        <template v-if="i > 0">{{ ' ' }}</template>
        <span class="ui-message-lines__part"><span v-if="i > 0" class="ui-message-lines__sep">·&nbsp;</span>{{ part.text }}<KestrelErrorIdCopy v-if="part.errorId && copyId" :id="part.errorId" variant="ghost" size="sm" class="ui-message-lines__copy" /></span>
      </template>
    </span>
  </span>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} {
  .ui-message-lines__technical {
    display: block;
    margin-block-start: var(--k-space-2);
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }

  .ui-message-lines__part {
    display: inline-block;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .ui-message-lines__copy {
    margin-inline-start: var(--k-space-2);
  }

  .ui-message-lines__part .ui-button {
    min-inline-size: var(--k-h-target-min);
    min-block-size: var(--k-h-target-min);
    margin-block: calc((var(--k-leading-sm) - var(--k-h-target-min)) / 2);
    vertical-align: middle;
  }
}
</style>
