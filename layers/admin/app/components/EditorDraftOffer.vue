<script setup lang="ts">
defineProps<{ stale: boolean }>()
const emit = defineEmits<{ restore: []; discard: [] }>()

const { t } = useT()
</script>

<template>
  <KestrelUiAlert :variant="stale ? 'warning' : 'info'" class="editor-draft">
    <template #title>{{ t('editor.draftTitle') }}</template>
    <p class="editor-draft__text">{{ t('editor.draftBody') }}</p>
    <p v-if="stale" class="editor-draft__text">{{ t('editor.draftStale') }}</p>
    <div class="editor-draft__actions">
      <KestrelUiButton type="button" variant="secondary" size="sm" @click="emit('restore')">{{ t('editor.draftRestore') }}</KestrelUiButton>
      <KestrelUiButton type="button" variant="ghost" size="sm" @click="emit('discard')">{{ t('editor.draftDiscard') }}</KestrelUiButton>
    </div>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.editor-draft__text {
  margin: 0 0 var(--space-2);
}
.editor-draft__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
