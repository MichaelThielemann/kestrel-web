<script setup lang="ts">
import { ref } from 'vue'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'

const props = defineProps<{ name: string }>()
const el = ref<HTMLElement | null>(null)
const clipped = useTruncated(el, () => props.name)
</script>

<template>
  <KestrelUiTooltip :disabled="!clipped">
    <span ref="el" class="media-folder-name">{{ name }}</span>
    <template #content>{{ name }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss" scoped>
.media-folder-name {
  flex: 1 1 auto;
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
