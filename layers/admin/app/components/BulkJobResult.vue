<script setup lang="ts">
import { computed } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { useBulkJobResult } from '#kestrel-admin/composables/useBulkJobResult'
import { useEntryReason } from '#kestrel-admin/composables/useEntryReason'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { bulkJobText, failedItem, isUnderWay } from '../utils/bulk-jobs'
import type { BulkVerb } from '../utils/bulk-outcome'
import { entryFailure } from '../utils/bulk-result'
import { findCollection } from '../utils/collections'
import { referrerPath } from '../utils/referrer-label'

const props = defineProps<{ job: BulkJob, verb: BulkVerb }>()
const emit = defineEmits<{ read: [id: string] }>()

const { t } = useT()
const { result, loading, error, gone, loadMore, reload } = useBulkJobResult(() => props.job, (job) => emit('read', job.id))

const refOf = (id: string) => ({ type: props.job.collection, id, fields: [] })
const entries = computed(() => [...(result.value?.failures.map((failure) => failure.id) ?? []), ...(result.value?.left ?? [])].map(refOf))
const { labelOf, canOpen } = useReferrerLabels(entries, () => true)
const shown = (id: string) => ({ id, name: labelOf(refOf(id)), ...(canOpen(refOf(id)) ? { to: referrerPath(refOf(id)) } : {}) })

const { schema } = useSchema()
const reasonOf = useEntryReason(() => findCollection(schema.value, props.job.collection))
const rows = computed(() => (result.value?.failures ?? []).map((failure) => {
  const item = failedItem(failure)
  return { ...entryFailure(item, reasonOf(item)), ...shown(failure.id), triable: failure.retryable }
}))
const left = computed(() => (result.value?.left ?? []).map(shown))
const line = computed(() => {
  const { tone, text } = bulkJobText(t, props.job, props.verb)
  return { tone, text: isUnderWay(props.job) && props.job.retryable > 0 ? { ...text, message: `${text.message} ${t('bulkJob.retryLater')}` } : text }
})
</script>

<template>
  <div class="ui-dialog__stack">
    <p v-if="gone">{{ t('bulkJob.gone') }}</p>
    <template v-else>
      <KestrelUiAlert v-if="job.state !== 'finished'" :variant="line.tone" live="off"><KestrelUiMessageLines :text="line.text" /></KestrelUiAlert>
      <KestrelBulkResult v-if="rows.length || left.length" :rows="rows" :left="left">
        <template v-if="result?.more" #more><KestrelUiButton size="sm" :loading="loading" class="bulk-job-result__more" @click="loadMore">{{ t('inbox.loadMore') }}</KestrelUiButton></template>
      </KestrelBulkResult>
      <KestrelUiAlert v-if="error" variant="error">
        <KestrelUiMessageLines :text="error" />
        <template #actions><KestrelUiButton size="sm" icon="rotate-cw" :loading="loading" @click="reload">{{ t('common.retry') }}</KestrelUiButton></template>
      </KestrelUiAlert>
      <KestrelUiLoadingText v-else-if="!result && loading">{{ t('bulkJob.resultLoading') }}</KestrelUiLoadingText>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.bulk-job-result__more {
  margin-block-start: var(--k-space-8);
}
</style>
