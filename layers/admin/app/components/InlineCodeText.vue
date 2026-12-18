<script setup lang="ts">
import { inlineCodeRuns } from '../utils/inline-code'

const props = defineProps<{ text: string }>()
const runs = computed(() => inlineCodeRuns(props.text))
</script>

<template>
  <span class="inline-code-text"><template v-for="(run, i) in runs" :key="i"><code v-if="run.code" class="inline-code-text__code">{{ run.text }}</code><template v-else>{{ run.text }}</template></template></span>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .inline-code-text__code {
  padding: 0 var(--k-space-2);
  border-radius: var(--k-radius-sm);
  background: var(--k-bg-subtle);
  font-family: var(--k-font-mono);
  overflow-wrap: anywhere;
}
</style>
