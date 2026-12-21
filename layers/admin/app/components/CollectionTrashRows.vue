<script setup lang="ts">
import type { TrashListRow } from '../utils/collection-trash'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ rows: readonly TrashListRow[] }>()
const { t } = useT()
</script>

<template>
  <ul class="collection-trash-rows" role="list">
    <li v-for="row in rows" :key="row.id" class="collection-trash-rows__row">
      <KestrelUiProgressRow truncate :title="row.name" :meta="row.meta" :message="row.message" :tone="row.tone" :status="row.status">
        <template v-if="row.lines?.length || row.holder" #details>
          <p v-for="line in row.lines" :key="line" class="collection-trash-rows__line">{{ line }}</p>
          <KestrelUiReferenceList v-if="row.holder" :items="[{ key: row.id, label: row.holder.name, to: row.holder.to }]" :label="t('trash.refusal.holderLabel')" />
        </template>
      </KestrelUiProgressRow>
    </li>
  </ul>
</template>

<style lang="scss" scoped>
.collection-trash-rows {
  margin: 0;
  padding: 0;
  list-style: none;
}
.collection-trash-rows__row + .collection-trash-rows__row { border-top: 1px solid var(--k-border); }
.collection-trash-rows__line {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
</style>
