<script setup lang="ts">
import type { TextOriginKind } from '../utils/text-origin'
import { useT } from '#kestrel-admin/composables/useT'

defineOptions({ inheritAttrs: false })
defineProps<{
  id?: string
  isImage: boolean
  missing: boolean
  origin: TextOriginKind | null
  disabled?: boolean
  placeholder?: string
}>()
const model = defineModel<string>({ required: true })
const emit = defineEmits<{ submit: [] }>()
const { t } = useT()

function onEnter(event: KeyboardEvent) {
  const field = event.target
  if (event.isComposing || !(field instanceof HTMLTextAreaElement) || field.readOnly || field.disabled) return
  event.preventDefault()
  emit('submit')
}
</script>

<template>
  <KestrelMediaTextField
    :id="id"
    :label="t('mediaViewer.alt')"
    :hint="isImage ? t('mediaViewer.altHint') : undefined"
    :warning="missing ? t('media.altMissing') : null"
    :origin="origin"
    :text="model"
    :cleanable="{
      value: model,
      multiline: true,
      disabled,
      write: (value: string) => {
        model = value
      },
    }"
  >
    <template #default="f">
      <KestrelUiTextarea
        v-model="model"
        :rows="3"
        :disabled="disabled"
        :placeholder="placeholder"
        v-bind="{ ...f, ...$attrs }"
        @keydown.enter.exact="onEnter"
      />
    </template>
  </KestrelMediaTextField>
</template>
