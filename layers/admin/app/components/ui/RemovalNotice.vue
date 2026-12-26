<script setup lang="ts">
import type { DisplayText } from '../../utils/display-text'
import UiAlert from './Alert.vue'
import UiMessageLines from './MessageLines.vue'

withDefaults(defineProps<{ heading: string; text: DisplayText; harmless?: boolean }>(), { harmless: false })
</script>

<template>
  <UiAlert :variant="harmless ? 'info' : 'warning'" live="off" class="ui-removal-notice">
    <template #title>{{ heading }}</template>
    <UiMessageLines :text="text" />
    <slot />
  </UiAlert>
</template>
