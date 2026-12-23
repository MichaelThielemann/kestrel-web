<script setup lang="ts">
import { codeSegments } from '../utils/export-messages'

const props = defineProps<{ text: string }>()
const runs = computed(() => codeSegments(props.text).map((run) => ({ ...run, parts: run.code ? run.text.split(/(?<=\w\.)/) : [run.text] })))
</script>

<template>
  <span class="inline-code-text"><template v-for="(run, i) in runs" :key="i"><code v-if="run.code" class="inline-code-text__code"><template v-for="(part, n) in run.parts" :key="n"><wbr v-if="n">{{ part }}</template></code><template v-else>{{ run.text }}</template></template></span>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .inline-code-text__code {
  padding: 0 var(--k-space-2);
  border-radius: var(--k-radius-sm);
  background: var(--k-bg-subtle);
  font-family: var(--k-font-mono);
  overflow-wrap: break-word;
}
</style>
