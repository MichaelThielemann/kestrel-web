<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'
import { summaryAreas } from '#kestrel-admin/utils/transfer'

const props = defineProps<{
  summary: Record<string, Record<string, number>> | null
  columns: readonly string[]
  areaOf: (area: string) => string
  label: string
}>()

const { t } = useT()
const areas = computed(() => summaryAreas(props.summary))
</script>

<template>
  <KestrelUiTableScroll :label="label">
    <KestrelUiTable stack>
      <template #head>
        <th scope="col">{{ t('transfer.col.area') }}</th>
        <th v-for="column in columns" :key="column" scope="col" class="transfer-summary__count">{{ t(`transfer.status.${column}`) }}</th>
      </template>
      <template #body>
        <tr v-for="area in areas" :key="area">
          <th scope="row" class="transfer-summary__area">{{ areaOf(area) }}</th>
          <td v-for="column in columns" :key="column" class="transfer-summary__count">{{ summary?.[area]?.[column] ?? 0 }}</td>
        </tr>
      </template>
    </KestrelUiTable>
  </KestrelUiTableScroll>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .transfer-summary__area {
    font-weight: var(--k-weight-semibold);
    text-align: start;
  }

  .transfer-summary__count {
    font-variant-numeric: tabular-nums;
  }
}
</style>
