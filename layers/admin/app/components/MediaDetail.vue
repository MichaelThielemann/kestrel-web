<script setup lang="ts">
import { computed, useId } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { draftChanged, draftOf, type MediaDetailDraft } from '../utils/media-detail'
import { dimensionsLabel } from '../utils/media-crop'
import { typeLabel } from '../utils/library'
import { metaOf, versionUnknownText } from '../utils/media-meta'
import { originKind, storedOriginsOf } from '../utils/text-origin'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const props = defineProps<{
  file: MediaItem
  dirty: boolean
  canSave: boolean
  canMove?: boolean
  canDelete: boolean
  busy?: boolean
  error?: DisplayText | null
  errorTone?: 'warning' | null
  diverged?: boolean
  gone?: boolean
  hideName?: boolean
}>()
const draft = defineModel<MediaDetailDraft>('draft', { required: true })
const emit = defineEmits<{ save: []; discard: []; move: []; delete: []; 'open-viewer': [] }>()

const { t } = useT()
const { formatSize, formatDateTime } = useAdminFormat()

const filename = computed({ get: () => draft.value.filename, set: (filename: string) => { draft.value = { ...draft.value, filename } } })
const alt = computed({ get: () => draft.value.alt, set: (value: string) => { draft.value = { ...draft.value, alt: value } } })
const altOrigin = computed(() => originKind(draft.value.alt, undefined, storedOriginsOf(props.file).alt, props.file.alt))
const nameEmpty = computed(() => draft.value.filename.trim() === '')
const isImage = computed(() => props.file.contentType.startsWith('image/'))
const altMissing = computed(() => isImage.value && draft.value.alt.trim() === '')
const ext = computed(() => typeLabel(props.file, t('media.typeFile')))
const uploaded = computed(() => (props.file.createdAt ? formatDateTime(props.file.createdAt) : null))
const editable = computed(() => props.canSave && !props.gone)
const versionUnknown = computed(() => editable.value && metaOf(props.file).updatedAt === null)
const lockId = useId()
function unsaved(name: keyof MediaDetailDraft): Record<string, string> {
  const stored = draftOf(props.file)
  return props.gone && draftChanged(stored, { ...stored, [name]: draft.value[name] }) ? { 'data-unsaved': '' } : {}
}
const canSubmit = computed(() => editable.value && props.dirty && !nameEmpty.value && !props.busy)
const showDelete = computed(() => props.canDelete && (props.gone || !props.diverged))

function submit() {
  if (canSubmit.value) emit('save')
}
</script>

<template>
  <div class="media-detail" :class="{ 'media-detail--titled': hideName }" data-test="media-detail">
    <div v-if="!hideName" class="media-detail__head">
      <h2 class="media-detail__name"><KestrelUiClipped :text="file.filename" /></h2>
    </div>
    <div class="media-detail__actions">
      <KestrelUiTooltip v-if="!gone">
        <KestrelUiButton variant="icon" size="sm" :to="file.path" external :download="file.filename" :aria-label="t('mediaDetail.download', { name: file.filename })" data-test="media-detail-download"><KestrelUiIcon name="download" :size="16" /></KestrelUiButton>
        <template #content>{{ t('mediaDetail.download', { name: file.filename }) }}</template>
      </KestrelUiTooltip>
      <KestrelUiTooltip v-if="canMove && !gone && !diverged">
        <KestrelUiButton variant="icon" size="sm" :disabled="busy" :aria-label="t('media.selection.move')" data-test="media-detail-move" @click="emit('move')"><KestrelUiIcon name="folder-input" :size="16" /></KestrelUiButton>
        <template #content>{{ t('media.selection.move') }}</template>
      </KestrelUiTooltip>
      <KestrelUiButton v-if="!gone" size="sm" variant="ghost" data-test="media-detail-all" @click="emit('open-viewer')">{{ t('mediaDetail.allDetails') }}</KestrelUiButton>
      <KestrelUiTooltip v-if="showDelete">
        <KestrelUiButton size="sm" variant="danger" icon="trash" class="media-detail__delete" :disabled="busy || gone" data-test="media-detail-delete" @click="emit('delete')"><span class="ui-button__hideable media-detail__delete-label">{{ t('common.delete') }}</span></KestrelUiButton>
        <template #content>{{ t('common.delete') }}</template>
      </KestrelUiTooltip>
    </div>
    <div class="media-detail__body">
      <div class="media-detail__preview">
        <KestrelMediaThumb :path="file.path" :version="file" :content-type="file.contentType" :alt="file.alt ?? ''" :variants="file.variants" />
      </div>
      <KestrelUiFactList class="media-detail__facts" values="end">
        <div><dt>{{ t('media.colType') }}</dt><dd>{{ ext }}</dd></div>
        <div><dt>{{ t('media.colSize') }}</dt><dd>{{ formatSize(file.size) }}</dd></div>
        <div><dt>{{ t('media.colDimensions') }}</dt><dd><KestrelUiEmptyText as="span" :value="dimensionsLabel(file)" /></dd></div>
        <div><dt>{{ t('media.colUploaded') }}</dt><dd><KestrelUiEmptyText as="span" :value="uploaded" /></dd></div>
      </KestrelUiFactList>
      <form class="media-detail__form" novalidate @submit.prevent="submit">
        <KestrelUiField :label="t('mediaDetail.name')" :error="nameEmpty ? t('mediaDetail.nameEmpty') : null">
          <template #default="f">
            <KestrelUiTextInput v-model="filename" :disabled="busy" :readonly="!editable" v-bind="{ ...f, ...unsaved('filename') }" />
          </template>
        </KestrelUiField>
        <KestrelMediaVersionLocked v-if="versionUnknown" :id="lockId" :reason="versionUnknownText(t)" data-test="media-texts-locked" />
        <KestrelUiField :label="t('mediaViewer.alt')" :hint="isImage ? t('mediaViewer.altHint') : undefined" :warning="altMissing ? t('media.altMissing') : null">
          <template #aside><KestrelMediaTextOriginBadge :kind="altOrigin" /></template>
          <template #default="f">
            <KestrelUiTextarea v-model="alt" :rows="3" :disabled="busy" :readonly="!editable || versionUnknown" v-bind="{ ...f, ...unsaved('alt'), ...(versionUnknown ? { 'aria-describedby': lockId } : {}) }" />
          </template>
        </KestrelUiField>
        <KestrelUiAlert v-if="diverged && !error" variant="warning" data-test="media-detail-unsaved">{{ t('mediaDetail.unsaved') }}</KestrelUiAlert>
        <KestrelUiAlert v-if="error" :variant="errorTone ?? 'error'"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
        <div v-if="canSave" class="media-detail__save">
          <KestrelUiButton v-if="!gone" type="submit" size="sm" variant="primary" :loading="busy" :disabled="!canSubmit" data-test="media-detail-save">{{ t('common.save') }}</KestrelUiButton>
          <KestrelUiButton v-if="dirty" size="sm" variant="ghost" :disabled="busy" data-test="media-detail-discard" @click="emit('discard')">{{ t('mediaDetail.discard') }}</KestrelUiButton>
        </div>
      </form>
      <KestrelMediaUsageSection :file-id="file.id" :open="true" />
    </div>
  </div>
</template>

<style lang="scss" scoped>
@use '../assets/scss/mixins';

.media-detail {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.media-detail__head { display: flex; align-items: center; justify-content: space-between; gap: var(--k-space-8); min-block-size: var(--k-h-panel-head); padding-inline: var(--k-space-12) var(--k-space-6); }
.media-detail__name {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  font-size: var(--k-text-md);
  line-height: var(--k-leading-md);
  font-weight: var(--k-weight-semibold);
}
.media-detail__actions { container: media-detail-actions / inline-size; display: flex; flex-wrap: wrap; align-items: center; gap: var(--k-space-2); padding: 0 var(--k-space-6) var(--k-space-6) var(--k-space-10); border-block-end: var(--k-line) solid var(--k-border); }
.media-detail__delete { flex: none; margin-inline-start: auto; }

@container media-detail-actions (max-width: 13rem) {
  .media-detail__delete-label { @include mixins.sr-only; }
}
.media-detail__body { display: flex; flex-direction: column; gap: var(--k-space-8); padding: var(--k-space-8) var(--k-space-10); min-width: 0; }
.media-detail--titled {
  .media-detail__actions,
  .media-detail__body { padding-inline: 0; }
}
.media-detail__preview {
  display: grid;
  place-items: center;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  background: var(--k-bg-active);
  border-radius: var(--k-radius-md);

  :deep(img) { width: 100%; height: 100%; object-fit: contain; }
}
.media-detail__form { display: flex; flex-direction: column; gap: var(--k-space-8); }
.media-detail__save { display: flex; flex-wrap: wrap; gap: var(--k-space-6); }
</style>
