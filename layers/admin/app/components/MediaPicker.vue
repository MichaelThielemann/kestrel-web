<script setup lang="ts">
import { ref, watch } from 'vue'
import { getLastMediaFolder } from '#kestrel-admin/composables/useMediaLibrary'
import { useT } from '#kestrel-admin/composables/useT'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { pickerUploadQuestion } from '../utils/questions'
import type { MediaAccept } from '#kestrel-core/app/utils/media-accept'

const props = defineProps<{
  open: boolean
  multiple?: boolean
  accept?: MediaAccept
  initialFolder?: string
  initialSelected?: string[]
}>()
const emit = defineEmits<{ confirm: [string[]]; 'update:open': [boolean] }>()
const { t } = useT()

const startFolder = ref('')
watch(
  () => props.open,
  (open) => {
    if (open) startFolder.value = props.initialFolder ?? getLastMediaFolder()
  },
  { immediate: true },
)
const library = ref<{ clearSelection: () => boolean; sending: () => boolean } | null>(null)

const ask = useConfirmQuestion()
const mayClose = async () => !library.value?.sending() || ask(pickerUploadQuestion(t))
async function close(): Promise<void> {
  if (await mayClose()) emit('update:open', false)
}
async function confirm(ids: string[]): Promise<void> {
  if (!(await mayClose())) return
  emit('confirm', ids)
  emit('update:open', false)
}

function onEscape(e: KeyboardEvent) {
  if (library.value?.clearSelection()) e.preventDefault()
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    size="screen"
    :title="multiple ? t('media.picker.titleMultiple') : t('media.picker.titleSingle')"
    @update:open="(v) => (v ? emit('update:open', v) : close())"
    @escape-key-down="onEscape"
  >
    <KestrelMediaLibrary
      ref="library"
      class="media-picker__library"
      pick
      :multiple="multiple"
      :accept="accept ?? 'any'"
      :initial-folder="startFolder"
      :initial-selected="initialSelected"
      @confirm="confirm"
      @cancel="close"
    />
  </KestrelUiDialog>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .media-library.media-picker__library {
  margin-inline: calc(-1 * var(--k-space-8));
}
</style>
