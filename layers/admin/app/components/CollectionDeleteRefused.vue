<script setup lang="ts">
import { computed } from 'vue'
import type { DeleteConflict } from '../composables/useListDelete'
import { shareReferrerReads, useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ collection: string; conflicts: DeleteConflict[] }>()
shareReferrerReads()
const { t } = useT()
const records = computed(() => props.conflicts.map((c) => ({ type: props.collection, id: c.id, fields: [] })))
const { labelOf } = useReferrerLabels(records)
const USED_ON_LIMIT = 3
</script>

<template>
  <KestrelUiRowList class="collection-refused">
    <li v-for="(conflict, i) in conflicts" :key="conflict.id" class="collection-refused__row">
      <KestrelUiProgressRow
        truncate
        :title="labelOf(records[i] ?? { type: collection, id: conflict.id, fields: [] })"
        tone="warning"
        :status="{ text: t('media.remove.inUseStatus'), icon: 'link', tone: 'warning' }"
      >
        <template #details>
          <KestrelReferrerList :refs="conflict.refs" :limit="USED_ON_LIMIT" :label="t('media.remove.usedOn')" />
        </template>
      </KestrelUiProgressRow>
    </li>
  </KestrelUiRowList>
</template>
