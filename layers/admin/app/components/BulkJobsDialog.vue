<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import type { FollowedJobs } from '#kestrel-admin/composables/useBulkJobFollow'
import type { RestoreOffer } from '../utils/restore-left'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { useT } from '#kestrel-admin/composables/useT'
import { bulkJobText, hasOutcomeToShow, isUnderWay, jobProgress, jobTitle, retryLabel } from '../utils/bulk-jobs'
import { worksOnFiles } from '../utils/bulk-files'
import { actionLabel, shortLabel } from '../utils/bulk-outcome'
import { undoLabel } from '../utils/bulk-undo'
import { removeJobQuestion } from '../utils/questions'
import { collectionTypeLabel } from '../utils/referrer-label'

const props = defineProps<{ jobs: FollowedJobs }>()
const open = defineModel<boolean>('open', { required: true })
const chosen = defineModel<string | null>('job', { required: true })
const emit = defineEmits<{ openerGone: [event: Event] }>()

const { t, lang } = useT()
const { collections } = useCollections()

const all = computed(() => props.jobs.jobs.value)
const job = computed<BulkJob | undefined>((before) =>
  chosen.value === null
    ? undefined
    : (all.value.find((entry) => entry.id === chosen.value) ?? (before?.id === chosen.value ? before : undefined)),
)
const title = computed(() =>
  job.value === undefined
    ? t('bulkJob.title.list')
    : jobTitle(t, job.value, props.jobs.verb(job.value), props.jobs.notRun(job.value)),
)
const loaded = ref(false)
const offer = shallowRef<RestoreOffer | null>(null)
const rerun = computed(() =>
  job.value === undefined || !loaded.value || !all.value.includes(job.value) ? undefined : retryLabel(t, job.value),
)
const undoable = computed(
  () => job.value !== undefined && all.value.includes(job.value) && props.jobs.undo.offered(job.value),
)
const others = computed(() => all.value.some((entry) => entry.id !== chosen.value))

function placeOf(entry: BulkJob): string {
  if (worksOnFiles(entry)) return t('media.title')
  return collectionTypeLabel(
    collections.value.find((collection) => collection.name === entry.collection),
    entry.collection,
    lang.value,
  )
}
const rows = computed(() =>
  all.value.map((entry) => {
    const verb = props.jobs.verb(entry)
    const action = actionLabel(t, verb)
    const progress = jobProgress(t, [entry])
    const line = bulkJobText(t, entry, verb, props.jobs.notRun(entry))
    const running = isUnderWay(entry)
    return {
      entry,
      running,
      title: t('bulkJob.rowTitle', { action, collection: placeOf(entry) }),
      meta: progress.valueText,
      progress: { ...progress, label: action, tone: running ? ('default' as const) : ('muted' as const) },
      tone: line.tone === 'warning' ? ('warning' as const) : ('default' as const),
      message: running && entry.rests === undefined ? undefined : line.text,
      rerun: entry.open > 0 ? retryLabel(t, entry) : undefined,
    }
  }),
)

async function retry(entry: BulkJob): Promise<void> {
  await props.jobs.retry(entry)
  if (props.jobs.jobs.value.some((other) => other.id === entry.id && isUnderWay(other)) && chosen.value !== null)
    open.value = false
}

async function undo(entry: BulkJob): Promise<void> {
  if ((await props.jobs.undo.run(entry)) && chosen.value !== null) open.value = false
}

const ask = useConfirmQuestion()
async function discard(entry: BulkJob): Promise<void> {
  if (!(await ask(removeJobQuestion(t, shortLabel(t, props.jobs.verb(entry)))))) return
  await props.jobs.discard(entry)
  if (chosen.value !== entry.id || all.value.some((other) => other.id === entry.id)) return
  if (others.value) chosen.value = null
  else open.value = false
}
</script>

<template>
  <KestrelUiDialog v-model:open="open" :title="title" @opener-gone="emit('openerGone', $event)">
    <KestrelBulkJobResult
      v-if="job"
      :key="job.id"
      :job="job"
      :verb="jobs.verb(job)"
      :origin="jobs.origin(job.id)"
      :not-run="jobs.notRun(job)"
      @read="jobs.markSeen"
      @gone="jobs.lost"
      @loaded="loaded = $event"
      @offer="offer = $event"
    />
    <KestrelUiRowList v-else>
      <li v-for="row in rows" :key="row.entry.id" class="bulk-jobs__row">
        <KestrelUiProgressRow
          :title="row.title"
          :meta="row.meta"
          :progress="row.progress"
          :tone="row.tone"
          :message="row.message"
        >
          <template #details>
            <div class="bulk-jobs__actions">
              <KestrelUiButton
                v-if="hasOutcomeToShow(row.entry) || row.entry.failed > 0 || jobs.corrected(row.entry)"
                size="sm"
                @click="chosen = row.entry.id"
                >{{ t('bulkJob.showResult') }}</KestrelUiButton
              >
              <KestrelUiButton
                v-if="row.rerun"
                size="sm"
                :loading="jobs.requested(row.entry.id) === 'retry'"
                @click="retry(row.entry)"
                >{{ row.rerun }}</KestrelUiButton
              >
              <KestrelUiButton
                v-if="jobs.undo.offered(row.entry)"
                size="sm"
                icon="rotate-ccw"
                :loading="jobs.undo.starting(row.entry.id)"
                @click="undo(row.entry)"
                >{{ undoLabel(t, row.entry) }}</KestrelUiButton
              >
              <KestrelUiButton
                v-if="row.running"
                size="sm"
                :loading="row.entry.state === 'cancelling' || jobs.requested(row.entry.id) === 'cancel'"
                @click="jobs.cancel(row.entry)"
                >{{ t('common.cancel') }}</KestrelUiButton
              >
            </div>
          </template>
        </KestrelUiProgressRow>
      </li>
    </KestrelUiRowList>
    <template #footer>
      <div
        v-if="job && (others || rerun || undoable)"
        class="bulk-jobs__aside"
        :class="{ 'bulk-jobs__aside--row': rerun && (others || undoable) }"
      >
        <KestrelUiButton v-if="others" variant="ghost" @click="chosen = null">{{
          t('bulkJob.showAll')
        }}</KestrelUiButton>
        <KestrelUiButton
          v-if="undoable"
          variant="ghost"
          icon="rotate-ccw"
          :loading="jobs.undo.starting(job.id)"
          @click="undo(job)"
          >{{ undoLabel(t, job) }}</KestrelUiButton
        >
        <KestrelUiButton
          v-if="rerun"
          variant="ghost"
          :loading="jobs.requested(job.id) === 'remove'"
          @click="discard(job)"
          >{{ t('bulkJob.remove') }}</KestrelUiButton
        >
      </div>
      <KestrelUiDialogCancel :alone="!rerun && !offer" :label="t('common.close')" @cancel="open = false" />
      <KestrelUiButton
        v-if="job && offer"
        :variant="rerun ? 'secondary' : 'primary'"
        :loading="offer.busy"
        :disabled="offer.busy"
        @click="offer.run()"
        >{{ t('trash.more.confirm') }}</KestrelUiButton
      >
      <KestrelUiButton
        v-if="job && rerun"
        variant="primary"
        :icon="job.open > 0 ? undefined : 'rotate-cw'"
        :loading="jobs.requested(job.id) === 'retry'"
        @click="retry(job)"
        >{{ rerun }}</KestrelUiButton
      >
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.bulk-jobs__row {
  padding-block: var(--k-space-8);
}

.bulk-jobs__row:first-child {
  padding-block-start: 0;
}

.bulk-jobs__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--k-space-6);
  margin-block-start: var(--k-space-4);
}

.bulk-jobs__aside {
  display: flex;
  flex-wrap: wrap;
  gap: var(--k-space-6);
  margin-inline-end: auto;
}

.bulk-jobs__aside--row {
  flex: 0 0 100%;
}

@media (min-width: 40.0625rem) {
  .bulk-jobs__aside > :first-child {
    margin-inline-start: calc(-1 * (var(--k-space-4) + var(--k-line)));
    padding-inline-start: var(--k-space-4);
  }
}

@media (max-width: 40rem) {
  .bulk-jobs__aside {
    display: contents;
  }
}
</style>
