<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { BlockNode } from '#kestrel-admin/types/api'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { usePagePreviewPreference } from '#kestrel-admin/composables/usePagePreviewPreference'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ content: BlockNode[], selectedId?: string | null }>()
defineEmits<{ select: [id: string | null] }>()

const { t } = useT()
const isPhone = useIsPhone()
const open = usePagePreviewPreference()
const viewportKnown = ref(false)
onMounted(() => {
  viewportKnown.value = true
})
const shown = computed(() => viewportKnown.value && (!isPhone.value || open.value))
</script>

<template>
  <aside class="editor3__preview" :class="{ 'editor3__preview--phone': isPhone }" :aria-label="t('preview.ariaLabel')">
    <KestrelUiButton
      v-if="isPhone"
      class="editor3__preview-toggle"
      variant="secondary"
      size="sm"
      :icon="open ? 'chevron-up' : 'chevron-down'"
      :aria-expanded="open"
      :aria-controls="open ? 'editor3-preview' : undefined"
      @click="open = !open"
    >
      {{ t(open ? 'preview.hide' : 'preview.show') }}
    </KestrelUiButton>
    <KestrelBlockPreview v-if="shown" id="editor3-preview" :content="content" :selected-id="selectedId" @select="$emit('select', $event)" />
  </aside>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .editor3__preview-toggle {
  align-self: flex-start;
}

#{$root} .editor3__preview--phone .block-preview__label {
  display: none;
}
</style>
