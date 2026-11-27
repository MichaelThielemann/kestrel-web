<script setup lang="ts">
import type { RemovalRow } from '../utils/media-removal-view'

defineProps<{ rows: RemovalRow[] }>()
const { t } = useT()
const USED_ON_LIMIT = 3
</script>

<template>
  <ul class="media-removal-list" role="list">
    <li v-for="row in rows" :key="row.id" class="media-removal-list__row">
      <KestrelUiProgressRow truncate :title="row.name" :message="row.message" :tone="row.tone" :status="row.status">
        <template #leading>
          <KestrelMediaThumb v-if="row.entry" :path="row.entry.path" :content-type="row.entry.contentType" alt="" />
          <KestrelUiIcon v-else name="folder" :size="16" />
        </template>
        <template v-if="row.refs.length" #details>
          <div class="media-removal-list__used">
            <span class="media-removal-list__used-label">{{ t('media.remove.usedOn') }}</span>
            <KestrelReferrerList :refs="row.refs" :limit="USED_ON_LIMIT" />
          </div>
        </template>
        <template v-if="row.requestId" #actions><KestrelErrorIdCopy :id="row.requestId" /></template>
      </KestrelUiProgressRow>
    </li>
  </ul>
</template>

<style lang="scss" scoped>
.media-removal-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.media-removal-list__row + .media-removal-list__row { border-top: 1px solid var(--color-border); }
.media-removal-list__used {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
}
.media-removal-list__used-label {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}
</style>
