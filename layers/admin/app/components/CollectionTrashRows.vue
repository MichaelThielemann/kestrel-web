<script setup lang="ts">
import type { TrashListRow } from '../utils/collection-trash'

defineProps<{ rows: readonly TrashListRow[] }>()
</script>

<template>
  <KestrelUiRowList class="collection-trash-rows">
    <li v-for="row in rows" :key="row.id" class="collection-trash-rows__row">
      <KestrelUiProgressRow truncate :title="row.name" :meta="row.meta" :message="row.message" :tone="row.tone" :status="row.status">
        <template v-if="row.refs?.length" #facts><KestrelReferrerList :refs="[...row.refs]" :label="row.refsLabel" /></template>
        <template v-if="row.parts" #details><KestrelBulkResultParts :parts="row.parts" :subject="row.name" /></template>
      </KestrelUiProgressRow>
    </li>
  </KestrelUiRowList>
</template>
