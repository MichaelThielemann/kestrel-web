<script setup lang="ts">
import type { MediaItem } from '#kestrel-admin/types/api'
import type { MediaDetailDraft } from '../utils/media-detail'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { countMessage } from '../utils/media-removal'

const props = defineProps<{
  file: MediaItem | null
  wide: boolean
  open: boolean
  dirty: boolean
  canSave: boolean
  canDelete: boolean
  trash?: boolean
  busy?: boolean
  error?: DisplayText | null
  errorTone?: 'warning' | null
  diverged?: boolean
  selectionCount?: number
  draft: MediaDetailDraft
}>()
const emit = defineEmits<{ save: []; discard: []; delete: []; 'open-viewer': []; 'update:open': [boolean]; 'update:draft': [MediaDetailDraft] }>()
const { t } = useT()

function discardForClose(): boolean {
  if (!props.dirty) return true
  if (!confirm(t('mediaDetail.dirtyLeave'))) return false
  emit('discard')
  return true
}

function onOpenChange(value: boolean) {
  if (!value && !discardForClose()) return
  emit('update:open', value)
}

function onOpenViewer() {
  if (!props.wide) {
    if (!discardForClose()) return
    emit('update:open', false)
  }
  emit('open-viewer')
}
</script>

<template>
  <aside v-if="wide" class="media-detail-column" :aria-label="t('mediaDetail.label')">
    <KestrelMediaDetail
      v-if="file" :draft="draft" :file="file" :dirty="dirty" :can-save="canSave" :can-delete="canDelete" :trash="trash" :busy="busy" :error="error" :error-tone="errorTone" :diverged="diverged"
      @update:draft="emit('update:draft', $event)" @save="emit('save')" @discard="emit('discard')" @delete="emit('delete')" @open-viewer="onOpenViewer"
    />
    <p v-else class="media-detail-column__empty" data-test="media-detail-empty">{{ selectionCount && selectionCount > 1 ? countMessage(t, 'media.selection.count', selectionCount) : t('mediaDetail.empty') }}</p>
  </aside>
  <KestrelUiDialog v-else :open="open && file !== null" size="md" :title="file?.filename ?? ''" :locked="busy" @update:open="onOpenChange">
    <KestrelMediaDetail
      v-if="file" :draft="draft" :file="file" :dirty="dirty" :can-save="canSave" :can-delete="canDelete" :trash="trash" :busy="busy" :error="error" :error-tone="errorTone" :diverged="diverged" hide-name
      @update:draft="emit('update:draft', $event)" @save="emit('save')" @discard="emit('discard')" @delete="emit('delete')" @open-viewer="onOpenViewer"
    />
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.media-detail-column {
  flex: 0 0 18rem;
  width: 18rem;
  min-height: 0;
  overflow-y: auto;
  border-inline-start: var(--k-line) solid var(--k-border);
  background: var(--k-bg-surface);
}
.media-detail-column__empty {
  margin: 0;
  padding: var(--k-space-12);
  color: var(--k-text-secondary);
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
}
</style>
