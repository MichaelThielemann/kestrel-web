<script setup lang="ts">
import type { MediaItem } from '#kestrel-admin/types/api'
import type { MediaDetailDraft } from '../utils/media-detail'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { fileQuestion } from '../utils/questions'

const props = defineProps<{
  usageSaid?: boolean
  file: MediaItem | null
  wide: boolean
  open: boolean
  dirty: boolean
  canSave: boolean
  canMove?: boolean
  canDelete: boolean
  busy?: boolean
  error?: DisplayText | null
  errorTone?: 'warning' | null
  diverged?: boolean
  gone?: boolean
  chosen?: string
  failed?: boolean
  draft: MediaDetailDraft
}>()
const emit = defineEmits<{
  save: []
  discard: []
  move: []
  delete: []
  'open-viewer': []
  'update:open': [boolean]
  'update:draft': [MediaDetailDraft]
}>()
const { t } = useT()

const ask = useConfirmQuestion()

async function discardForClose(): Promise<boolean> {
  if (!props.dirty) return true
  if (!(await ask(fileQuestion(t, props.file?.filename ?? '', props.gone)))) return false
  emit('discard')
  return true
}

async function onOpenChange(value: boolean) {
  if (!value && !(await discardForClose())) return
  emit('update:open', value)
}

async function onOpenViewer() {
  if (!props.wide) {
    if (!(await discardForClose())) return
    emit('update:open', false)
  }
  emit('open-viewer')
}
</script>

<template>
  <aside v-if="wide" class="media-detail-column" :aria-label="t('mediaDetail.label')">
    <KestrelMediaDetail
      :usage-said="usageSaid"
      v-if="file"
      :draft="draft"
      :file="file"
      :dirty="dirty"
      :can-save="canSave"
      :can-move="canMove"
      :can-delete="canDelete"
      :busy="busy"
      :error="error"
      :error-tone="errorTone"
      :diverged="diverged"
      :gone="gone"
      @update:draft="emit('update:draft', $event)"
      @save="emit('save')"
      @discard="emit('discard')"
      @move="emit('move')"
      @delete="emit('delete')"
      @open-viewer="onOpenViewer"
    />
    <template v-else-if="!failed">
      <div class="media-detail-column__head" />
      <KestrelUiEmptyState
        icon="info"
        class="media-detail-column__empty"
        data-test="media-detail-empty"
        :title="chosen ?? t('mediaDetail.empty')"
      />
    </template>
  </aside>
  <KestrelUiDialog
    v-else
    :open="open && file !== null"
    size="md"
    :title="file?.filename ?? ''"
    :title-file="file?.filename"
    :locked="busy"
    @update:open="onOpenChange"
  >
    <KestrelMediaDetail
      :usage-said="usageSaid"
      v-if="file"
      :draft="draft"
      :file="file"
      :dirty="dirty"
      :can-save="canSave"
      :can-move="canMove"
      :can-delete="canDelete"
      :busy="busy"
      :error="error"
      :error-tone="errorTone"
      :diverged="diverged"
      :gone="gone"
      hide-name
      @update:draft="emit('update:draft', $event)"
      @save="emit('save')"
      @discard="emit('discard')"
      @move="emit('move')"
      @delete="emit('delete')"
      @open-viewer="onOpenViewer"
    />
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-detail-column {
  flex: 0 0 18rem;
  width: 18rem;
  min-height: 0;
  overflow-y: auto;
  border-inline-start: var(--k-line) solid var(--k-border);
  background: var(--k-bg-surface);
}
.media-detail-column__head {
  @include mixins.bar-height;
}
.media-detail-column__empty {
  margin: var(--k-space-8);
}
</style>
