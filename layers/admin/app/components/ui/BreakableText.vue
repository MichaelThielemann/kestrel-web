<script setup lang="ts">
import { computed } from 'vue'
import { wordBreakParts } from '../../utils/word-breaks'

const props = withDefaults(defineProps<{ text: string; breaks?: boolean }>(), { breaks: true })
const parts = computed(() => (props.breaks ? wordBreakParts(props.text) : [props.text]))
</script>

<template>
  <template v-for="(part, i) in parts" :key="i">{{ part }}<wbr v-if="breaks"></template>
</template>
