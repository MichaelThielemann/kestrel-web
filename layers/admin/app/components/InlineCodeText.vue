<script setup lang="ts">
import { codeSegments } from '../utils/export-messages'

const props = defineProps<{ text: string }>()
const words = (code: string) => code.split(/( )/).map((word) => ({ option: word.startsWith('-'), parts: word.split(/(?<=\w\.)/) }))
const runs = computed(() => codeSegments(props.text).map((run) => ({ ...run, words: run.code ? words(run.text) : [] })))
</script>

<template>
  <span class="inline-code-text"><template v-for="(run, i) in runs" :key="i"><code v-if="run.code" class="inline-code-text__code"><span v-for="(word, w) in run.words" :key="w" :class="{ 'inline-code-text__option': word.option }"><template v-for="(part, n) in word.parts" :key="n"><wbr v-if="n">{{ part }}</template></span></code><template v-else>{{ run.text }}</template></template></span>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .inline-code-text__code {
  padding: 0 var(--k-space-2);
  border-radius: var(--k-radius-sm);
  background: var(--k-bg-subtle);
  font-family: var(--k-font-mono);
  overflow-wrap: break-word;
  hyphens: manual;
}

#{$root} .inline-code-text__option {
  white-space: nowrap;
}
</style>
