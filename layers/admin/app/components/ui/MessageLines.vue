<script setup lang="ts">
import { computed } from 'vue'
import { TECHNICAL_LINE } from '../../utils/api-failure'

const props = defineProps<{ text: string }>()

const parts = computed(() => {
  const at = props.text.indexOf(TECHNICAL_LINE)
  return at === -1 ? { message: props.text, technical: '' } : { message: props.text.slice(0, at), technical: props.text.slice(at + TECHNICAL_LINE.length) }
})
</script>

<template>
  <span class="ui-message-lines">
    <span class="ui-message-lines__message">{{ parts.message }}</span>
    <span v-if="parts.technical" class="ui-message-lines__technical">{{ parts.technical }}</span>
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
    overflow-wrap: anywhere;
  }
}
</style>
