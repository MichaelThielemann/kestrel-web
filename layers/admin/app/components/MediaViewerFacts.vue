<script setup lang="ts">
import { computed } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import { folderOrigin, typeLabel } from '../utils/library'
import { dimensionsLabel } from '../utils/media-crop'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useSeenFields } from '#kestrel-admin/composables/useSeenFields'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ file: MediaItem }>()

const { t } = useT()
const { formatSize, formatDateTime } = useAdminFormat()
const { seesMediaField } = useSeenFields()

const uploaded = computed(() => (props.file.createdAt ? formatDateTime(props.file.createdAt) : null))
const updated = computed(() => {
  const { createdAt, updatedAt } = props.file
  if (!updatedAt || !createdAt || updatedAt <= createdAt) return null
  const changed = formatDateTime(updatedAt)
  return changed === formatDateTime(createdAt) ? null : changed
})
</script>

<template>
  <KestrelUiFactList class="media-viewer__info" values="end">
    <div>
      <dt>{{ t('media.colType') }}</dt>
      <dd>{{ typeLabel(file, t('media.typeFile')) }}</dd>
    </div>
    <div>
      <dt>{{ t('media.colSize') }}</dt>
      <dd>{{ formatSize(file.size) }}</dd>
    </div>
    <div>
      <dt>{{ t('media.colDimensions') }}</dt>
      <dd><KestrelUiEmptyText as="span" :value="dimensionsLabel(file)" /></dd>
    </div>
    <div>
      <dt>{{ t('mediaViewer.folder') }}</dt>
      <dd>{{ folderOrigin(file.folder, t('media.topLevel')) }}</dd>
    </div>
    <div v-if="seesMediaField('createdAt')">
      <dt>{{ t('mediaViewer.uploaded') }}</dt>
      <dd><KestrelUiEmptyText as="span" :value="uploaded" /></dd>
    </div>
    <div v-if="updated" data-test="viewer-updated">
      <dt>{{ t('mediaViewer.updated') }}</dt>
      <dd>{{ updated }}</dd>
    </div>
  </KestrelUiFactList>
</template>
