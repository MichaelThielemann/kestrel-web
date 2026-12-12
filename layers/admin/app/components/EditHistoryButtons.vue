<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ saving: boolean; canUndo: boolean; canRedo: boolean }>()
const emit = defineEmits<{ undo: []; redo: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiTooltip side="bottom">
    <KestrelUiButton type="button" variant="ghost" size="sm" icon="undo" :disabled="saving || !canUndo" :aria-label="t('history.undo')" aria-keyshortcuts="Control+Z Meta+Z" @click="emit('undo')" />
    <template #content>{{ t('history.undo') }} <kbd class="edit-history__kbd">{{ t('history.keyUndo') }}</kbd></template>
  </KestrelUiTooltip>
  <KestrelUiTooltip side="bottom">
    <KestrelUiButton type="button" variant="ghost" size="sm" icon="redo" :disabled="saving || !canRedo" :aria-label="t('history.redo')" aria-keyshortcuts="Control+Y Meta+Y Control+Shift+Z Meta+Shift+Z" @click="emit('redo')" />
    <template #content>{{ t('history.redo') }} <kbd class="edit-history__kbd">{{ t('history.keyRedo') }}</kbd></template>
  </KestrelUiTooltip>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .edit-history__kbd {
    padding: 0 var(--space-1);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    font-family: inherit;
    font-size: var(--text-xs);
  }
}
</style>
