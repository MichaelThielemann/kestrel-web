<script setup lang="ts">
import { isUnworded } from '../utils/display-text'
import { computed } from 'vue'
import type { TrashDialogState } from '../composables/useCollectionTrash'
import { countMessage } from '../utils/count-message'
import { problemText, type TrashListRow, type TrashProblem } from '../utils/collection-trash'
import { failedRowStatus } from '../utils/progress-row'
import { RETURN_STATUS, returnWarning } from '../utils/trash-draft'
import { shareReferrerReads } from '#kestrel-admin/composables/useReferrerLabels'
import { useT } from '#kestrel-admin/composables/useT'

const PREVIEW = 8
const props = defineProps<{ state: TrashDialogState | null, busy: boolean }>()
const emit = defineEmits<{ confirm: [], cancel: [] }>()

shareReferrerReads()
const { t } = useT()
const open = computed(() => props.state !== null)
const mode = computed(() => props.state?.mode ?? 'purge')
const none = computed(() => props.state?.mode === 'problems' && props.state.restored === 0)
const outcome = computed(() => props.state?.outcome ?? null)
const notices = computed(() => [props.state?.gaps, props.state?.offline, props.state?.unoffered, props.state?.undeclared, props.state?.replaced].filter((notice) => notice != null))
const stayFix = computed(() => {
  const problems = props.state?.problems ?? []
  return problems.every((problem) => problem.server === true && problem.named !== true) ? 'trash.problems.stayServer.fix' : undefined
})
const running = computed(() => props.busy && !props.state?.startFailure && (mode.value === 'purge' || mode.value === 'empty'))
const rowCount = computed(() => props.state?.rows.length ?? 0)
const title = computed(() => {
  if (mode.value === 'outcome') return outcome.value?.failure ? t('trash.outcome.failedTitle') : t('trash.outcome.stoppedTitle')
  if (mode.value === 'problems') return none.value ? t('trash.problems.titleNone') : t('trash.problems.title')
  if (mode.value === 'empty') return t('trash.dialog.emptyTitle')
  if (mode.value === 'restore') return props.state?.total === 1 ? t('trash.restoreDialog.titleNamed', { name: props.state?.rows[0]?.name ?? '' }) : t('trash.restoreDialog.title', { n: props.state?.total ?? 0 })
  return rowCount.value === 1 ? t('trash.dialog.purgeTitleNamed', { name: props.state?.rows[0]?.name ?? '' }) : t('trash.dialog.purgeTitle', { n: rowCount.value })
})
const returning = computed(() => (props.state?.rows ?? []).map((row) => ({ ...row, comesBack: row.comesBack ?? 'live' as const })))
const omitting = computed(() => returning.value.some((row) => row.omits))
const warning = computed(() => (omitting.value ? countMessage(t, returning.value.every((row) => row.translation) ? 'trash.omit.warnTranslation' : 'trash.omit.warn', rowCount.value) : returnWarning(t, returning.value)))
const only = computed(() => (omitting.value && rowCount.value === 1 ? returning.value[0]?.message : undefined))
const next = computed(() => (mode.value === 'restore' ? props.state?.next ?? 0 : 0))
const onlyDrafts = computed(() => returning.value.every((row) => row.comesBack === 'draft' || row.comesBack === 'offline'))
const shown = computed(() => (omitting.value ? returning.value : returning.value.slice(0, PREVIEW)))
const more = computed(() => rowCount.value - shown.value.length)
const rows = computed<TrashListRow[]>(() => {
  const asking = mode.value === 'restore'
  return shown.value.map((row) => ({ id: row.id, name: row.name, meta: row.locales.join(', ') || undefined, message: row.message, status: asking ? { text: t(row.omits ? 'trash.omit.status' : RETURN_STATUS[row.comesBack]), icon: row.omits ? 'triangle-alert' as const : 'globe' as const, tone: 'warning' as const } : undefined }))
})
function problemRow(problem: TrashProblem, restored: number): TrashListRow {
  const tone = isUnworded(problem.text) ? 'danger' as const : 'warning' as const
  const status = failedRowStatus(restored, { text: problem.parts ? t('trash.problems.partial') : t('trash.problems.notRestored'), icon: tone === 'danger' ? 'circle-x' : 'triangle-alert', tone })
  return {
    id: problem.id,
    name: problem.name,
    message: problemText(problem),
    tone,
    ...(status ? { status } : {}),
    ...(problem.refs === undefined ? {} : { refs: problem.refs }),
    ...(problem.refsLabel === undefined ? {} : { refsLabel: problem.refsLabel }),
    ...(problem.parts === undefined ? {} : { parts: problem.parts }),
  }
}
const problemRows = computed<TrashListRow[]>(() => (props.state?.problems ?? []).map((problem) => problemRow(problem, props.state?.restored ?? 0)))
const stopLabel = computed(() => {
  if (props.state?.stoppable) return t('media.remove.stop')
  return mode.value === 'restore' && (next.value > 0 || (props.state?.restored ?? 0) > 0) ? t('trash.omit.leave') : t('common.cancel')
})
const progress = computed(() => props.state?.progress ?? null)
const progressText = computed(() => (mode.value === 'empty' || !progress.value ? t('trash.emptying') : t('trash.progress', { done: progress.value.done, total: progress.value.total })))
const confirmLabel = computed(() => {
  if (running.value) return t('list.deleteRunning')
  if (mode.value === 'empty') return t('trash.emptyAll')
  const n = mode.value === 'restore' ? (props.state?.total ?? 0) : rowCount.value
  if (mode.value === 'purge') return n === 1 ? t('trash.purge') : t('trash.purgeEntries', { n })
  if (omitting.value) return n === 1 ? t('trash.omit.confirm') : t('trash.omit.confirmEntries', { n })
  if (onlyDrafts.value) return n === 1 ? t('trash.restoreAsDraft') : t('trash.restoreAsDraftEntries', { n })
  return n === 1 ? t('trash.restore') : t('trash.restoreEntries', { n })
})
</script>

<template>
  <KestrelUiDialog :open="open" :title="title" :locked="busy && !state?.stoppable" @update:open="(v) => { if (!v) emit('cancel') }">
    <div v-if="state" class="ui-dialog__stack collection-trash-dialog__stack">
      <template v-if="state.mode === 'problems'">
        <KestrelCollectionTrashRows :rows="problemRows" />
        <KestrelUiFailureLines :cause="t('trash.problems.stayNamed')" :fix="stayFix ? t(stayFix) : undefined" />
        <KestrelRestoredEntries v-if="notices.length" :heading="countMessage(t, 'trash.restored', state.restored)" :notices="notices" />
        <KestrelUiNoteLine v-else-if="state.restored > 0" tone="success">{{ countMessage(t, 'trash.problems.restored', state.restored) }}</KestrelUiNoteLine>
      </template>
      <template v-else-if="state.mode === 'restore'">
        <KestrelUiAlert variant="warning">
          <p>{{ warning }}</p>
          <KestrelUiMessageLines v-if="only" class="collection-trash-dialog__only" :text="only" />
          <p v-if="state.emptyNote">{{ t('trash.restoreDialog.emptyNote') }}</p>
        </KestrelUiAlert>
        <KestrelBulkStartFailure v-if="state.startFailure" :failure="state.startFailure" />
        <KestrelCollectionTrashRows v-if="!only" :rows="rows" />
        <KestrelUiFixLine v-if="state.fix" :fix="state.fix" />
        <p v-if="more > 0" class="collection-trash-dialog__more">{{ t('trash.dialog.more', { n: more }) }}</p>
        <KestrelUiNoteLine v-if="state.restored > 0" tone="success">{{ state.restoredName === undefined ? countMessage(t, 'trash.restoreDialog.already', state.restored) : t('trash.restoreDialog.alreadyNamed', { name: state.restoredName }) }}</KestrelUiNoteLine>
        <p v-if="next > 0" class="collection-trash-dialog__more">{{ countMessage(t, 'trash.omit.next', next) }}</p>
      </template>
      <template v-else-if="state.mode === 'outcome' && outcome">
        <KestrelUiAlert v-if="outcome.failure" variant="error"><KestrelUiMessageLines :text="outcome.failure" /></KestrelUiAlert>
        <KestrelUiAlert v-else variant="info"><p>{{ t('trash.purgeStopped') }}</p></KestrelUiAlert>
        <p>{{ t('trash.outcome.counts', { purged: outcome.purged, total: state.total, remaining: outcome.remaining }) }}</p>
      </template>
      <template v-else>
        <KestrelUiLoadingText v-if="running">{{ progressText }}</KestrelUiLoadingText>
        <p>{{ state.mode === 'empty' ? (state.total === 1 ? t('trash.dialog.emptyWarnOne') : t('trash.dialog.emptyWarn', { n: state.total })) : rowCount === 1 ? t('trash.dialog.purgeWarnOne') : t('trash.dialog.purgeWarn') }} {{ t('common.irreversible') }}</p>
        <KestrelUiAlert variant="warning">
          <p>{{ (state.mode === 'empty' ? state.total : rowCount) === 1 ? t('trash.dialog.historyOne') : t('trash.dialog.history') }}</p>
        </KestrelUiAlert>
        <KestrelCollectionTrashRows v-if="state.mode === 'purge'" :rows="rows" />
        <p v-if="state.mode === 'purge' && more > 0" class="collection-trash-dialog__more">{{ t('trash.dialog.more', { n: more }) }}</p>
      </template>
    </div>
    <template #footer>
      <template v-if="state?.mode === 'problems' || state?.mode === 'outcome' || state?.finished">
        <KestrelUiButton variant="secondary" @click="emit('cancel')">{{ t('list.close') }}</KestrelUiButton>
      </template>
      <template v-else>
        <KestrelUiDialogCancel :disabled="busy && !state?.stoppable" :label="stopLabel" @cancel="emit('cancel')" />
        <KestrelUiButton :variant="mode === 'restore' && !omitting ? 'primary' : 'danger-primary'" :loading="busy" :disabled="busy" @click="$event.detail > 1 || emit('confirm')">{{ confirmLabel }}</KestrelUiButton>
      </template>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.collection-trash-dialog__more { margin: 0; color: var(--k-text-secondary); }
.collection-trash-dialog__only { display: block; margin-block-start: var(--k-space-6); }
:deep(p) { margin: 0; }
:deep(p + p) { margin-block-start: var(--k-space-6); }
</style>
