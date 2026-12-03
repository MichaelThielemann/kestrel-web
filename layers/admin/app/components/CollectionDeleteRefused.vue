<script setup lang="ts">
import { computed } from 'vue'
import type { DeleteConflict } from '../composables/useListBatchActions'

const props = defineProps<{ collection: string; conflicts: DeleteConflict[] }>()
const { t } = useT()
const records = computed(() => props.conflicts.map((c) => ({ type: props.collection, id: c.id, field: '' })))
const { labelOf } = useReferrerLabels(records)
const USED_ON_LIMIT = 3

function rowTitle(record: { type: string; id: string; field: string }): string {
  const label = labelOf(record)
  return label === `${record.type}/${record.id}` ? t('list.untitled') : label
}
</script>

<template>
  <ul class="collection-refused" role="list">
    <li v-for="(conflict, i) in conflicts" :key="conflict.id" class="collection-refused__row">
      <KestrelUiProgressRow truncate :title="rowTitle(records[i] ?? { type: collection, id: conflict.id, field: '' })" tone="warning" :status="{ text: t('media.remove.inUseStatus'), icon: 'link', tone: 'warning' }">
        <template #details>
          <KestrelReferrerList :refs="conflict.refs" :limit="USED_ON_LIMIT" :label="t('media.remove.usedOn')" />
        </template>
      </KestrelUiProgressRow>
    </li>
  </ul>
</template>

<style lang="scss" scoped>
.collection-refused {
  margin: 0;
  padding: 0;
  list-style: none;
}
.collection-refused__row + .collection-refused__row { border-top: 1px solid var(--color-border); }
</style>
