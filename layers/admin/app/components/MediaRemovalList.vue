<script setup lang="ts">
import type { RemovalRow } from '../utils/media-removal-view'
import { useT } from '#kestrel-admin/composables/useT'
import { formatCount } from '../utils/count-format'
import { technicalOf } from '../utils/display-text'
import { pluralRule } from '../utils/validation-text'

defineProps<{ rows: RemovalRow[] }>()
const { t, lang } = useT()
const USED_ON_LIMIT = 3
const copiesBesideId = (row: RemovalRow) => row.message !== undefined && technicalOf(row.message).some((part) => part.errorId === row.requestId)
</script>

<template>
  <KestrelUiRowList class="media-removal-list">
    <li v-for="row in rows" :key="row.id" class="media-removal-list__row">
      <KestrelUiProgressRow truncate :title="row.name" :meta="row.meta" :message="row.message" :tone="row.tone" :status="row.status">
        <template #leading>
          <KestrelMediaThumb v-if="row.entry" :path="row.entry.path" :content-type="row.entry.contentType" alt="" />
          <KestrelUiIcon v-else :name="row.icon ?? (row.folder ? 'folder' : 'file-text')" :size="16" />
        </template>
        <template v-if="row.refs.length || row.hidden" #details>
          <KestrelReferrerList v-if="row.refs.length" class="media-removal-list__used" :refs="row.refs" :limit="USED_ON_LIMIT" :label="t('media.remove.usedOn')" />
          <p v-if="row.hidden" class="media-removal-list__hidden">{{ t(`list.deleteUsedHidden_${pluralRule(lang, row.hidden)}`, { n: formatCount(row.hidden, lang) }) }}</p>
        </template>
        <template v-if="row.requestId && !copiesBesideId(row)" #actions><KestrelErrorIdCopy :id="row.requestId" /></template>
      </KestrelUiProgressRow>
    </li>
  </KestrelUiRowList>
</template>

<style lang="scss" scoped>
.media-removal-list__hidden {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
</style>
