<script setup lang="ts">
import type { TextOriginKind } from '../utils/text-origin'
import { useT } from '#kestrel-admin/composables/useT'

defineOptions({ inheritAttrs: false })
defineProps<{ id?: string; isImage: boolean; missing: boolean; origin: TextOriginKind | null; disabled?: boolean; placeholder?: string }>()
const model = defineModel<string>({ required: true })
const { t } = useT()
</script>

<template>
  <KestrelUiField :id="id" :label="t('mediaViewer.alt')" :hint="isImage ? t('mediaViewer.altHint') : undefined" :warning="missing ? t('media.altMissing') : null">
    <template #aside><KestrelMediaTextOriginBadge :kind="origin" /></template>
    <template #default="f">
      <KestrelUiTextarea v-model="model" :rows="3" :disabled="disabled" :placeholder="placeholder" v-bind="{ ...f, ...$attrs }" />
    </template>
  </KestrelUiField>
</template>
