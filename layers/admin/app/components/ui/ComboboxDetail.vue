<script setup lang="ts">
import { ref } from 'vue'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'

const props = defineProps<{ text: string }>()
const el = ref<HTMLElement | null>(null)
const truncated = useTruncated(el, () => props.text)
</script>

<template>
  <KestrelUiTooltip :disabled="!truncated" side="bottom">
    <span ref="el" class="ui-combobox__detail ui-combobox__detail--line">{{ text }}</span>
    <template #content>{{ text }}</template>
  </KestrelUiTooltip>
</template>
