<script setup lang="ts">
import { computed } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { useBulkJobResult } from '#kestrel-admin/composables/useBulkJobResult'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'
import { bulkJobText, failedItem, isUnderWay } from '../utils/bulk-jobs'
import type { BulkVerb } from '../utils/bulk-outcome'
import { resultReason } from '../utils/bulk-result'
import { referrersOf } from '../utils/references'
import { referrerPath } from '../utils/referrer-label'

const props = defineProps<{ job: BulkJob, verb: BulkVerb }>()
const emit = defineEmits<{ read: [id: string] }>()

const { t } = useT()
const { result, loading, error, gone, loadMore, reload } = useBulkJobResult(() => props.job, (job) => emit('read', job.id))

const refOf = (id: string) => ({ type: props.job.collection, id, fields: [] })
const entries = computed(() => [...(result.value?.failures.map((failure) => failure.id) ?? []), ...(result.value?.left ?? [])].map(refOf))
const { labelOf, canOpen } = useReferrerLabels(entries, () => true)
const shown = (id: string) => ({ id, name: labelOf(refOf(id)), ...(canOpen(refOf(id)) ? { to: referrerPath(refOf(id)) } : {}) })

const rows = computed(() => (result.value?.failures ?? []).map((failure) => {
  const item = failedItem(failure)
  return { ...shown(failure.id), reason: resultReason(t, item), triable: failure.retryable, refs: referrersOf(item.details), ...(failure.written === true ? { written: true } : {}) }
}))
const left = computed(() => (result.value?.left ?? []).map(shown))
const line = computed(() => bulkJobText(t, props.job, props.verb))
</script>

<template>
  <div class="ui-dialog__stack">
    <p v-if="gone">{{ t('bulkJob.gone') }}</p>
    <template v-else>
      <p v-if="isUnderWay(job)">{{ line.text.message }}</p>
      <KestrelUiAlert v-else :variant="line.tone" live="off"><KestrelUiMessageLines :text="line.text" /></KestrelUiAlert>
      <KestrelUiAlert v-if="error" variant="error">
        <KestrelUiMessageLines :text="error" />
        <template #actions><KestrelUiButton size="sm" icon="rotate-cw" :loading="loading" @click="reload">{{ t('common.retry') }}</KestrelUiButton></template>
      </KestrelUiAlert>
      <KestrelBulkResult v-if="result" :rows="rows" :left="left">
        <template v-if="result.more" #more><KestrelUiButton size="sm" :loading="loading" class="bulk-job-result__more" @click="loadMore">{{ t('inbox.loadMore') }}</KestrelUiButton></template>
      </KestrelBulkResult>
      <KestrelUiLoadingText v-else-if="loading">{{ t('bulkJob.resultLoading') }}</KestrelUiLoadingText>
    </template>
  </div>
</template>

<style lang="scss" scoped>
.bulk-job-result__more {
  margin-block-start: var(--k-space-8);
}
</style>
