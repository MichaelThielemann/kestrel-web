<script setup lang="ts">
import { computed, onUnmounted, watch } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import { useBulkJobResult } from '#kestrel-admin/composables/useBulkJobResult'
import type { JobOrigin } from '#kestrel-admin/composables/useBulkJobs'
import { removesEntries, useEntryRows } from '#kestrel-admin/composables/useEntryRows'
import { useFileRows } from '#kestrel-admin/composables/useFileRows'
import { useRestoreRows } from '#kestrel-admin/composables/useRestoreRows'
import { useRestoredCorrections } from '#kestrel-admin/composables/useRestoredCorrections'
import { useT } from '#kestrel-admin/composables/useT'
import { worksOnFiles } from '../utils/bulk-files'
import { bulkJobText, isUnderWay, jobLocale, jobStateText } from '../utils/bulk-jobs'
import type { BulkVerb } from '../utils/bulk-outcome'

const props = withDefaults(defineProps<{ job: BulkJob, verb: BulkVerb, origin?: JobOrigin, notRun?: number }>(), { origin: undefined, notRun: 0 })
const emit = defineEmits<{ read: [job: BulkJob], gone: [id: string], loaded: [is: boolean] }>()

const { t } = useT()
const { result, loading, error, gone, loadMore, reload } = useBulkJobResult(() => props.job, (job) => emit('read', job))
const stopGone = watch(gone, (is) => { if (is) emit('gone', props.job.id) })
const stopLoaded = watch(() => result.value !== null, (is) => emit('loaded', is), { immediate: true })
onUnmounted(() => {
  stopGone()
  stopLoaded()
})

const restores = props.verb.kind === 'restore'
const useRows = worksOnFiles(props.job) ? useFileRows : restores ? useRestoreRows : useEntryRows
const { rows, left } = useRows({ job: () => props.job, verb: () => props.verb, origin: () => props.origin, result })
const restoredTexts = useRestoredCorrections()
const corrected = computed(() => restoredTexts.noticeOf(props.job, result.value?.corrected ?? [], props.origin))
const spokenLocale = computed(() => (removesEntries(props.verb) ? undefined : jobLocale(props.job) ?? props.origin?.locale))

const line = computed(() => {
  if (props.job.state === 'finished') return props.job.failed > 0 ? undefined : bulkJobText(t, props.job, props.verb, props.notRun)
  const { tone, text } = jobStateText(t, props.job, props.notRun)
  return { tone, text: isUnderWay(props.job) && props.job.retryable > 0 ? { ...text, message: `${text.message} ${t('bulkJob.retryLater')}` } : text }
})
</script>

<template>
  <div class="ui-dialog__stack">
    <p v-if="gone">{{ t('bulkJob.gone') }}</p>
    <template v-else>
      <p v-if="spokenLocale">{{ t('list.publishLocale', { locale: spokenLocale.toUpperCase() }) }}</p>
      <KestrelUiAlert v-if="line" :variant="line.tone" live="off"><KestrelUiMessageLines :text="line.text" /></KestrelUiAlert>
      <KestrelUiAlert v-if="corrected" variant="info" live="off" data-test="bulk-corrected"><KestrelUiMessageLines :text="corrected" /></KestrelUiAlert>
      <KestrelBulkResult v-if="rows.length || left.length" :rows="rows" :left="left" :unloaded="result?.unloaded" :restores="restores">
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
