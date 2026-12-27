<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ text: DisplayText }>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiAlert variant="warning" class="translation-source-failed">
    <KestrelUiMessageLines :text="text" />
    <template #actions
      ><KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" @click="emit('retry')">{{
        t('editor.translationSourceRetry')
      }}</KestrelUiButton></template
    >
  </KestrelUiAlert>
</template>
