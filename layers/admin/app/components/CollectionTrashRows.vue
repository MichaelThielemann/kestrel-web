<script setup lang="ts">
import type { TrashListRow } from '../utils/collection-trash'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ rows: readonly TrashListRow[] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiRowList class="collection-trash-rows">
    <li v-for="row in rows" :key="row.id" class="collection-trash-rows__row">
      <KestrelUiProgressRow truncate :title="row.name" :meta="row.meta" :message="row.message" :tone="row.tone" :status="row.status">
        <template v-if="row.holder || row.parts" #details>
          <KestrelUiReferenceList v-if="row.holder" :items="[{ key: row.id, label: row.holder.name, to: row.holder.to }]" :label="t('trash.refusal.holderLabel')" />
          <KestrelBulkResultParts v-if="row.parts" :parts="row.parts" :subject="row.name" />
        </template>
      </KestrelUiProgressRow>
    </li>
  </KestrelUiRowList>
</template>
