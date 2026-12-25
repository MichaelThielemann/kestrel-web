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
const emit = defineEmits<{ read: [job: BulkJob], gone: [id: string], loaded: [is: boolean] }>()

const { t } = useT()
const { schema } = useSchema()
const reasonOf = useEntryReason(() => findCollection(schema.value, props.job.collection))
const { result, loading, error, gone, loadMore, reload } = useBulkJobResult(() => props.job, (job) => emit('read', job))
const stopGone = watch(gone, (is) => { if (is) emit('gone', props.job.id) })
const stopLoaded = watch(() => result.value !== null, (is) => emit('loaded', is), { immediate: true })
onUnmounted(() => {
  stopGone()
  stopLoaded()
})

const locale = computed(() => jobLocale(props.job) ?? props.origin?.locale)
const deletes = computed(() => props.verb.kind === 'delete' || props.verb.kind === 'trash')
const spokenLocale = computed(() => (deletes.value ? undefined : locale.value))
const refOf = (id: string) => ({ type: props.job.collection, id, fields: [], ...(locale.value === undefined ? {} : { locale: locale.value }) })
const nameOf = (id: string) => props.origin?.names[id]
const isDeleted = (failure: Pick<EntryFailure, 'gone' | 'written'>) => failure.gone === true || (deletes.value && failure.written === true)
const listed = computed(() => (result.value?.failures ?? []).map((failure) => {
  const item = failedItem(failure)
  return { ...entryFailure(item, reasonOf(item, locale.value)), triable: failure.retryable }
}))
const unnamed = computed(() => [...listed.value.filter((failure) => !isDeleted(failure)).map((failure) => failure.id), ...(result.value?.left ?? [])].filter((id) => nameOf(id) === undefined).map(refOf))
const { labelOf, canOpen, isGone } = useReferrerLabels(unnamed, () => true)
const isMissing = (id: string) => nameOf(id) === undefined && isGone(refOf(id))
function shown(id: string, deleted: boolean) {
  const name = nameOf(id)
  if (deleted || isMissing(id)) return { id, name: name ?? t('bulkJob.deletedEntry') }
  const query = locale.value === undefined ? '' : `?locale=${encodeURIComponent(locale.value)}`
  return { id, name: name ?? labelOf(refOf(id)), ...(name !== undefined || canOpen(refOf(id)) ? { to: `${referrerPath(refOf(id))}${query}` } : {}) }
}
const rows = computed(() => listed.value.map((failure) => ({
  ...failure,
  ...(isMissing(failure.id) ? { reason: { message: t('list.entryGone'), fix: t('list.entryGone.fix') }, refs: [] } : {}),
  ...shown(failure.id, isDeleted(failure)),
})))
const left = computed(() => (result.value?.left ?? []).map((id) => shown(id, false)))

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
