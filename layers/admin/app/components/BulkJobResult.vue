<script setup lang="ts">
import { computed, onUnmounted, watch } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { useBulkJobResult } from '#kestrel-admin/composables/useBulkJobResult'
import type { JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { useEntryReason } from '#kestrel-admin/composables/useEntryReason'
import { useReferrerLabels } from '#kestrel-admin/composables/useReferrerLabels'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useT } from '#kestrel-admin/composables/useT'
import { failedItem, isUnderWay, jobLocale, jobStateText } from '../utils/bulk-jobs'
import type { BulkVerb } from '../utils/bulk-outcome'
import { entryFailure, type EntryFailure } from '../utils/bulk-result'
import { findCollection } from '../utils/collections'
import { referrerPath } from '../utils/referrer-label'

const props = defineProps<{ job: BulkJob, verb: BulkVerb, origin?: JobOrigin }>()
const emit = defineEmits<{ read: [job: BulkJob], gone: [id: string] }>()

const { t } = useT()
const { result, loading, error, gone, loadMore, reload } = useBulkJobResult(() => props.job, (job) => emit('read', job))
const stopGone = watch(gone, (is) => { if (is) emit('gone', props.job.id) })
onUnmounted(stopGone)

const locale = computed(() => jobLocale(props.job) ?? props.origin?.locale)
const spokenLocale = computed(() => (props.verb.kind === 'delete' || props.verb.kind === 'trash' ? undefined : locale.value))
const refOf = (id: string) => ({ type: props.job.collection, id, fields: [], ...(locale.value === undefined ? {} : { locale: locale.value }) })
const nameOf = (id: string) => props.origin?.names[id]
const unnamed = computed(() => [...(result.value?.failures.map((failure) => failure.id) ?? []), ...(result.value?.left ?? [])].filter((id) => nameOf(id) === undefined).map(refOf))
const { labelOf, canOpen } = useReferrerLabels(unnamed, () => true)
function shown(id: string, failure?: EntryFailure) {
  const name = nameOf(id)
  const opens = name === undefined ? canOpen(refOf(id)) : failure?.gone !== true
  const query = locale.value === undefined ? '' : `?locale=${encodeURIComponent(locale.value)}`
  return { id, name: name ?? labelOf(refOf(id)), ...(opens ? { to: `${referrerPath(refOf(id))}${query}` } : {}) }
}

const { schema } = useSchema()
const reasonOf = useEntryReason(() => findCollection(schema.value, props.job.collection))
const rows = computed(() => (result.value?.failures ?? []).map((failure) => {
  const item = failedItem(failure)
  const failed = entryFailure(item, reasonOf(item, locale.value))
  return { ...failed, ...shown(failure.id, failed), triable: failure.retryable }
}))
const left = computed(() => (result.value?.left ?? []).map((id) => shown(id)))
const line = computed(() => {
  const { tone, text } = jobStateText(t, props.job)
  return { tone, text: isUnderWay(props.job) && props.job.retryable > 0 ? { ...text, message: `${text.message} ${t('bulkJob.retryLater')}` } : text }
})
</script>

<template>
  <div class="ui-dialog__stack">
    <p v-if="gone">{{ t('bulkJob.gone') }}</p>
    <template v-else>
      <p v-if="spokenLocale">{{ t('list.publishLocale', { locale: spokenLocale.toUpperCase() }) }}</p>
      <KestrelUiAlert v-if="job.state !== 'finished'" :variant="line.tone" live="off"><KestrelUiMessageLines :text="line.text" /></KestrelUiAlert>
      <KestrelBulkResult v-if="rows.length || left.length" :rows="rows" :left="left" :unloaded="result?.unloaded">
        <template #more><KestrelUiButton size="sm" :loading="loading" @click="loadMore">{{ t('inbox.loadMore') }}</KestrelUiButton></template>
      </KestrelBulkResult>
      <KestrelUiAlert v-if="error" variant="error">
        <KestrelUiMessageLines :text="error" />
        <template #actions><KestrelUiButton size="sm" icon="rotate-cw" :loading="loading" @click="reload">{{ t('bulkJob.resultReload') }}</KestrelUiButton></template>
      </KestrelUiAlert>
      <KestrelUiLoadingText v-else-if="!result && loading">{{ t('bulkJob.resultLoading') }}</KestrelUiLoadingText>
    </template>
  </div>
</template>
