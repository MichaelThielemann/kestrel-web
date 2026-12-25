<script setup lang="ts">
import { computed } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import type { FollowedJobs } from '#kestrel-admin/composables/useBulkJobFollow'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useT } from '#kestrel-admin/composables/useT'
import { bulkJobText, hasOutcomeToShow, isUnderWay, jobProgress, jobTitle, retryLabel } from '../utils/bulk-jobs'
import { actionLabel } from '../utils/bulk-outcome'
import { collectionTypeLabel } from '../utils/referrer-label'

const props = defineProps<{ jobs: FollowedJobs }>()
const open = defineModel<boolean>('open', { required: true })
const chosen = defineModel<string | null>('job', { required: true })
const emit = defineEmits<{ openerGone: [event: Event] }>()

const { t, lang } = useT()
const { collections } = useCollections()

const all = computed(() => props.jobs.jobs.value)
const job = computed<BulkJob | undefined>((before) => (chosen.value === null ? undefined : all.value.find((entry) => entry.id === chosen.value) ?? (before?.id === chosen.value ? before : undefined)))
const title = computed(() => (job.value === undefined ? t('bulkJob.title.list') : jobTitle(t, job.value, props.jobs.verb(job.value))))
const rerun = computed(() => (job.value === undefined || !all.value.includes(job.value) ? undefined : retryLabel(t, job.value)))
const others = computed(() => all.value.some((entry) => entry.id !== chosen.value))

const rows = computed(() => all.value.map((entry) => {
  const verb = props.jobs.verb(entry)
  const action = actionLabel(t, verb)
  const progress = jobProgress(t, [entry])
  const line = bulkJobText(t, entry, verb)
  const running = isUnderWay(entry)
  return {
    entry, running,
    title: t('bulkJob.rowTitle', { action, collection: collectionTypeLabel(collections.value.find((collection) => collection.name === entry.collection), entry.collection, lang.value) }),
    meta: progress.valueText,
    progress: { ...progress, label: action, tone: running ? 'default' as const : 'muted' as const },
    tone: line.tone === 'warning' ? 'warning' as const : 'default' as const,
    message: running && entry.rests === undefined ? undefined : line.text,
    rerun: entry.open > 0 ? retryLabel(t, entry) : undefined,
  }
}))

async function retry(entry: BulkJob): Promise<void> {
  await props.jobs.retry(entry)
  if (props.jobs.jobs.value.some((other) => other.id === entry.id && isUnderWay(other)) && chosen.value !== null) open.value = false
}
</script>

<template>
  <KestrelUiDialog v-model:open="open" :title="title" @opener-gone="emit('openerGone', $event)">
    <KestrelBulkJobResult v-if="job" :key="job.id" :job="job" :verb="jobs.verb(job)" :origin="jobs.origin(job.id)" @read="jobs.markSeen" @gone="jobs.lost" />
    <KestrelUiRowList v-else>
      <li v-for="row in rows" :key="row.entry.id" class="bulk-jobs__row">
        <KestrelUiProgressRow :title="row.title" :meta="row.meta" :progress="row.progress" :tone="row.tone" :message="row.message">
          <template #details>
            <div class="bulk-jobs__actions">
              <KestrelUiButton v-if="hasOutcomeToShow(row.entry) || row.entry.failed > 0" size="sm" @click="chosen = row.entry.id">{{ t('bulkJob.showResult') }}</KestrelUiButton>
              <KestrelUiButton v-if="row.rerun" size="sm" :loading="jobs.requested(row.entry.id) === 'retry'" @click="retry(row.entry)">{{ row.rerun }}</KestrelUiButton>
              <KestrelUiButton v-if="row.running" size="sm" :loading="row.entry.state === 'cancelling' || jobs.requested(row.entry.id) === 'cancel'" @click="jobs.cancel(row.entry)">{{ t('common.cancel') }}</KestrelUiButton>
            </div>
          </template>
        </KestrelUiProgressRow>
      </li>
    </KestrelUiRowList>
    <template #footer>
      <KestrelUiButton v-if="job && others" variant="ghost" @click="chosen = null">{{ t('bulkJob.showAll') }}</KestrelUiButton>
      <KestrelUiDialogCancel :alone="!rerun" :label="t('common.close')" @cancel="open = false" />
      <KestrelUiButton v-if="job && rerun" variant="primary" :icon="job.open > 0 ? undefined : 'rotate-cw'" :loading="jobs.requested(job.id) === 'retry'" @click="retry(job)">{{ rerun }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.bulk-jobs__row {
  padding-block: var(--k-space-8);
}

.bulk-jobs__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--k-space-6);
  margin-block-start: var(--k-space-4);
}
</style>
