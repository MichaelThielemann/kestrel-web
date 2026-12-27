<script setup lang="ts">
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ stale: boolean; savedAt: number; disabled?: boolean }>()
const emit = defineEmits<{ restore: []; discard: [] }>()

const { t } = useT()
const { formatDateTime } = useAdminFormat()
</script>

<template>
  <KestrelUiAlert :variant="stale ? 'warning' : 'info'" class="editor-draft">
    <template #title>{{ t('editor.draftTitle') }}</template>
    <p class="editor-draft__text">{{ t('editor.draftBody', { date: formatDateTime(savedAt) }) }}</p>
    <p v-if="stale" class="editor-draft__text">{{ t('editor.draftStale') }}</p>
    <p class="editor-draft__text">{{ t('editor.draftUndoHint') }}</p>
    <template #actions>
      <KestrelUiButton
        type="button"
        variant="secondary"
        size="sm"
        icon="rotate-ccw"
        :disabled="disabled"
        @click="emit('restore')"
        >{{ t('editor.draftRestore') }}</KestrelUiButton
      >
      <KestrelUiButton
        type="button"
        variant="ghost"
        size="sm"
        icon="trash"
        :disabled="disabled"
        @click="emit('discard')"
        >{{ t('editor.draftDiscard') }}</KestrelUiButton
      >
    </template>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.editor-draft__text {
  margin: 0;
}
.editor-draft__text + .editor-draft__text {
  margin-block-start: var(--k-space-6);
}
</style>
