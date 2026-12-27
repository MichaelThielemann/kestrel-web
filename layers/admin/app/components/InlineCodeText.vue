<script setup lang="ts">
import { breakParts } from '../utils/break-parts'
import { codeSegments } from '../utils/export-messages'

const props = defineProps<{ text: string }>()
const words = (code: string) =>
  code.split(/( )/).map((word) => ({
    option: word.startsWith('-'),
    whole: /\w-\w/.test(word) && !word.startsWith('-'),
    parts: word.split(/(?<=\w\.)/),
  }))
const runs = computed(() =>
  codeSegments(props.text).map((run) => ({
    ...run,
    words: run.code ? words(run.text) : [],
    parts: run.code ? [] : breakParts(run.text),
  })),
)
</script>

<template>
  <span class="inline-code-text"
    ><template v-for="(run, i) in runs" :key="i"
      ><KestrelUiCode v-if="run.code" lang="zxx"
        ><span
          v-for="(word, w) in run.words"
          :key="w"
          :class="{ 'inline-code-text__option': word.option, 'inline-code-text__whole': word.whole }"
          ><template v-for="(part, n) in word.parts" :key="n"><wbr v-if="n" />{{ part }}</template></span
        ></KestrelUiCode
      ><template v-else
        ><template v-for="(part, n) in run.parts" :key="n"><wbr v-if="n" />{{ part }}</template></template
      ></template
    ></span
  >
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .inline-code-text__option {
  white-space: nowrap;
}

#{$root} .inline-code-text__whole {
  display: inline-block;
  max-inline-size: 100%;
}
</style>
