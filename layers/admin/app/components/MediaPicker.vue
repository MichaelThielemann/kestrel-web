<script setup lang="ts">
import { ref, watch } from 'vue'
import { getLastMediaFolder } from '#kestrel-admin/composables/useMediaLibrary'
import { useT } from '#kestrel-admin/composables/useT'
import type { MediaAccept } from '#kestrel-core/app/utils/media-accept'

const props = defineProps<{ open: boolean; multiple?: boolean; accept?: MediaAccept; initialFolder?: string; initialSelected?: string[] }>()
const emit = defineEmits<{ confirm: [string[]]; 'update:open': [boolean] }>()
const { t } = useT()

const startFolder = ref('')
watch(() => props.open, (open) => {
  if (open) startFolder.value = props.initialFolder ?? getLastMediaFolder()
}, { immediate: true })
const library = ref<{ clearSelection: () => boolean } | null>(null)

function onEscape(e: KeyboardEvent) {
  if (library.value?.clearSelection()) e.preventDefault()
}
</script>

<template>
  <KestrelUiDialog :open="open" size="screen" :title="multiple ? t('media.picker.titleMultiple') : t('media.picker.titleSingle')" @update:open="(v) => emit('update:open', v)" @escape-key-down="onEscape">
    <KestrelMediaLibrary
      ref="library"
      pick
      :multiple="multiple"
      :accept="accept ?? 'any'"
      :initial-folder="startFolder"
      :initial-selected="initialSelected"
      @confirm="(ids) => { emit('confirm', ids); emit('update:open', false) }"
      @cancel="emit('update:open', false)"
    />
  </KestrelUiDialog>
</template>
