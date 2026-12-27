<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ saving: boolean; canUndo: boolean; canRedo: boolean }>()
const emit = defineEmits<{ undo: []; redo: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiTooltip side="bottom">
    <KestrelUiButton
      type="button"
      variant="icon"
      size="md"
      icon="undo"
      :disabled="saving || !canUndo"
      :aria-label="t('history.undo')"
      aria-keyshortcuts="Control+Z Meta+Z"
      @click="emit('undo')"
    />
    <template #content
      >{{ t('history.undo') }} <KestrelUiKbd>{{ t('history.keyUndo') }}</KestrelUiKbd></template
    >
  </KestrelUiTooltip>
  <KestrelUiTooltip side="bottom">
    <KestrelUiButton
      type="button"
      variant="icon"
      size="md"
      icon="redo"
      :disabled="saving || !canRedo"
      :aria-label="t('history.redo')"
      aria-keyshortcuts="Control+Y Meta+Y Control+Shift+Z Meta+Shift+Z"
      @click="emit('redo')"
    />
    <template #content
      >{{ t('history.redo') }} <KestrelUiKbd>{{ t('history.keyRedo') }}</KestrelUiKbd></template
    >
  </KestrelUiTooltip>
</template>
