<script setup lang="ts">
import UiMessageLines from './MessageLines.vue'
import UiNoteLine from './NoteLine.vue'
import type { DisplayText } from '../../utils/display-text'

defineProps<{ said: DisplayText | null, saidId: string, note: DisplayText | null, noteId: string }>()
</script>

<template>
  <UiNoteLine v-if="said !== null" :id="saidId" tone="error" size="sm" toned class="ui-datepicker__missing" role="alert"><UiMessageLines :text="said" /></UiNoteLine>
  <UiNoteLine v-if="note !== null" :id="noteId" tone="warning" size="sm" toned class="ui-datepicker__missing ui-datepicker__note" role="alert"><UiMessageLines :text="note" /></UiNoteLine>
</template>
