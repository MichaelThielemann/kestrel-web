<script setup lang="ts">
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useExportRefusals } from '#kestrel-admin/composables/useExportRefusals'
import { useT } from '#kestrel-admin/composables/useT'
import type { TransferReportItem } from '#kestrel-admin/types/api'
import { exportedEntryLink } from '../utils/exported-entry'

const props = defineProps<{ jobId: string; areaOf: (area: string) => string }>()

const { t } = useT()
const capabilities = useCapabilities()
const { collections } = useCollections()
const { items, total, left, loading, error, foreign, loadMore } = useExportRefusals(props.jobId, props.areaOf)
const linkTo = (item: TransferReportItem) =>
  exportedEntryLink(
    item,
    {
      users: capabilities.has('listUsers') && capabilities.has('updateUser'),
      media: capabilities.has('listMedia'),
      collection: (name) =>
        capabilities.hasVerb(
          name,
          collections.value.some((entry) => entry.name === name && entry.mode === 'single') ? 'get' : 'readAny',
        ),
    },
    collections.value,
  )
</script>

<template>
  <template v-if="items.length">
    <h3 class="transfer-entries__heading">{{ t('transfer.export.unreadable.list', { n: total }) }}</h3>
    <KestrelTransferEntryList :items="items" :total="total" :area-of="areaOf" :link-to="linkTo" all>
      <template #more
        >{{ t('transfer.export.unreadable.more', { n: left }) }}
        <KestrelUiButton size="sm" :loading="loading" @click="loadMore">{{
          t('inbox.loadMore')
        }}</KestrelUiButton></template
      >
    </KestrelTransferEntryList>
  </template>
  <KestrelUiLoadingText v-else-if="loading">{{ t('transfer.export.unreadable.loading') }}</KestrelUiLoadingText>
  <KestrelUiAlert v-if="error" :variant="foreign ? 'warning' : 'error'">
    <KestrelUiMessageLines :text="error" />
    <template v-if="!foreign" #actions
      ><KestrelUiButton size="sm" icon="rotate-cw" :loading="loading" @click="loadMore">{{
        t('bulkJob.resultReload')
      }}</KestrelUiButton></template
    >
  </KestrelUiAlert>
</template>
