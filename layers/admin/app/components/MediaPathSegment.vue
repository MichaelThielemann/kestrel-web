<script setup lang="ts">
import { ref } from 'vue'
import { useTruncated } from '#kestrel-admin/composables/useTruncated'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ text: string; icon?: 'folder'; labelClass?: string }>()

const labelEl = ref<HTMLElement | null>(null)
const clipped = useTruncated(labelEl, () => props.text)
</script>

<template>
  <KestrelUiTooltip :disabled="!clipped">
    <KestrelUiButton type="button" variant="ghost" size="sm" :icon="icon" v-bind="$attrs"
      ><span ref="labelEl" class="media-path-segment__label" :class="labelClass"><slot /></span
    ></KestrelUiButton>
    <template #content>{{ text }}</template>
  </KestrelUiTooltip>
</template>

<style lang="scss" scoped>
.media-path-segment__label {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
