<script setup lang="ts">
import type { TrashListRow } from '../utils/collection-trash'

defineProps<{ rows: readonly TrashListRow[] }>()
const REFS_SHOWN = 3
const usesOf = (row: TrashListRow) =>
  row.message === undefined && ((row.refs?.length ?? 0) > 0 || row.more !== undefined)
</script>

<template>
  <KestrelUiRowList class="collection-trash-rows">
    <li v-for="row in rows" :key="row.id" class="collection-trash-rows__row">
      <KestrelUiProgressRow
        truncate
        :title="row.name"
        :meta="row.meta"
        :message="row.message"
        :tone="row.tone"
        :status="row.status"
      >
        <template v-if="row.message && row.refs?.length" #facts
          ><KestrelReferrerList :refs="[...row.refs]" :label="row.refsLabel"
        /></template>
        <template v-if="row.parts || usesOf(row)" #details>
          <KestrelBulkResultParts v-if="row.parts" :parts="row.parts" :subject="row.name" />
          <template v-else>
            <KestrelReferrerList
              v-if="row.refs?.length"
              :refs="[...row.refs]"
              :limit="REFS_SHOWN"
              :label="row.refsLabel"
            />
            <p v-if="row.more" class="collection-trash-rows__more">{{ row.more }}</p>
          </template>
        </template>
      </KestrelUiProgressRow>
    </li>
  </KestrelUiRowList>
</template>

<style lang="scss" scoped>
.collection-trash-rows__more {
  margin: 0;
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
</style>
