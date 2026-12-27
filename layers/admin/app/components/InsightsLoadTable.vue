<script setup lang="ts">
import type { LoadSeries } from '#kestrel-admin/utils/insights-load'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import { formatMemory, formatMs, formatShare, formatStretch } from '#kestrel-admin/utils/insights-format'

const props = defineProps<{ series: LoadSeries; formatAt: (at: number) => string }>()

const { t } = useT()
const { lang } = useAdminFormat()

const COLUMNS = ['memory', 'colHeap', 'colExternal', 'cpu', 'loop', 'loopDelay', 'database', 'held'] as const

const rows = computed(() => {
  const share = (value: number) => formatShare(value, lang.value, true)
  const memory = (value: number) => formatMemory(value, lang.value)
  const measured = props.series.points.map(({ at, sample: s }) => ({
    at,
    missing: null,
    cells: [
      memory(s.rssBytes),
      memory(s.heapUsedBytes),
      memory(s.externalBytes),
      share(s.cpuShare),
      share(s.loopShare),
      formatMs(s.loopDelayMaxMs, lang.value),
      share(s.busyShare),
      share(s.groupShare),
    ],
  }))
  const gaps = props.series.gaps.map((gap) => ({ at: gap.to, missing: formatStretch(gap.ms, lang.value), cells: [] }))
  return [...measured, ...gaps].sort((a, b) => b.at - a.at || Number(a.missing !== null) - Number(b.missing !== null))
})
</script>

<template>
  <div class="insights-load-table">
    <KestrelUiTableScroll :label="`${t('insights.load.title')}, ${t('insights.load.viewTable')}`">
      <KestrelUiTable class="insights-table" stack>
        <template #head>
          <th scope="col">{{ t('insights.colWhen') }}</th>
          <th v-for="column in COLUMNS" :key="column" scope="col" data-numeric>{{ t(`insights.load.${column}`) }}</th>
        </template>
        <template #body>
          <tr v-for="row in rows" :key="`${row.at}:${row.missing !== null}`">
            <td v-if="row.missing !== null" :colspan="COLUMNS.length + 1" class="insights-load-table__gap">
              {{ t('insights.load.gapRow', { time: row.missing }) }}
            </td>
            <template v-else>
              <td class="insights-nowrap">{{ formatAt(row.at) }}</td>
              <td v-for="(cell, i) in row.cells" :key="i" data-numeric>{{ cell }}</td>
            </template>
          </tr>
        </template>
      </KestrelUiTable>
    </KestrelUiTableScroll>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .insights-load-table {
    display: flex;
    flex-direction: column;

    @media (min-width: 40.0625rem) {
      max-block-size: 24rem;
    }

    &__gap {
      color: var(--k-text-secondary);
    }
  }
}
</style>
