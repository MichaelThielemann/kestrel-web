<script setup lang="ts">
import type { RemovalRow } from '../utils/media-removal-view'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ rows: RemovalRow[] }>()
const { t } = useT()
const USED_ON_LIMIT = 3
</script>

<template>
  <KestrelUiRowList class="media-removal-list">
    <li v-for="row in rows" :key="row.id" class="media-removal-list__row">
      <KestrelUiProgressRow truncate :title="row.name" :meta="row.meta" :message="row.message" :tone="row.tone" :status="row.status">
        <template #leading>
          <KestrelMediaThumb v-if="row.entry" :path="row.entry.path" :content-type="row.entry.contentType" alt="" />
          <KestrelUiIcon v-else :name="row.icon ?? (row.folder ? 'folder' : 'file-text')" :size="16" />
        </template>
        <template v-if="row.refs.length" #details>
          <KestrelReferrerList class="media-removal-list__used" :refs="row.refs" :limit="USED_ON_LIMIT" :label="t('media.remove.usedOn')" />
        </template>
        <template v-if="row.requestId" #actions><KestrelErrorIdCopy :id="row.requestId" /></template>
      </KestrelUiProgressRow>
    </li>
  </KestrelUiRowList>
</template>
