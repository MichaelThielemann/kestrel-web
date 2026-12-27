<script setup lang="ts">
import UiMessageLines from './MessageLines.vue'
import UiNoteLine from './NoteLine.vue'
import type { MessageLine } from '../../utils/message-line'

defineProps<{ lines: readonly MessageLine[] }>()
</script>

<template>
  <UiNoteLine
    v-for="{ id, tone, text } in lines"
    :id="id"
    :key="id"
    :tone="tone"
    size="sm"
    toned
    class="ui-datepicker__missing"
    role="alert"
    ><UiMessageLines :text="text"
  /></UiNoteLine>
</template>
