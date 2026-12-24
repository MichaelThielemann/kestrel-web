<script setup lang="ts">
import { computed } from 'vue'
import type { TrashDialogState } from '../composables/useCollectionTrash'
import { countMessage } from '../utils/count-message'
import type { TrashListRow } from '../utils/collection-trash'
import { useT } from '#kestrel-admin/composables/useT'

const PREVIEW = 8
const props = defineProps<{ state: TrashDialogState | null, busy: boolean }>()
const emit = defineEmits<{ confirm: [], cancel: [] }>()

const { t } = useT()
const open = computed(() => props.state !== null)
const mode = computed(() => props.state?.mode ?? 'purge')
const none = computed(() => props.state?.mode === 'problems' && props.state.restored === 0)
const outcome = computed(() => props.state?.outcome ?? null)
const onlyServerErrors = computed(() => (props.state?.problems ?? []).every((problem) => problem.server === true))
const onlyTranslations = computed(() => (props.state?.rows ?? []).length > 0 && (props.state?.rows ?? []).every((row) => row.translation === true))
const running = computed(() => props.busy && (mode.value === 'purge' || mode.value === 'empty'))
const rowCount = computed(() => props.state?.rows.length ?? 0)
const title = computed(() => {
  if (mode.value === 'outcome') return outcome.value?.failure ? t('trash.outcome.failedTitle') : t('trash.outcome.stoppedTitle')
  if (mode.value === 'problems') return none.value ? t('trash.problems.titleNone') : t('trash.problems.title')
  if (mode.value === 'empty') return t('trash.dialog.emptyTitle')
  if (mode.value === 'restore') return props.state?.total === 1 ? t('trash.restoreDialog.titleNamed', { name: props.state?.rows[0]?.name ?? '' }) : t('trash.restoreDialog.title', { n: props.state?.total ?? 0 })
  return rowCount.value === 1 ? t('trash.dialog.purgeTitleNamed', { name: props.state?.rows[0]?.name ?? '' }) : t('trash.dialog.purgeTitle', { n: rowCount.value })
})
const comesBack = computed(() => props.state?.comesBack ?? 'live')
const warnKey = computed(() => {
  const translation = onlyTranslations.value
  if (comesBack.value === 'draft') return translation ? 'trash.restoreDialog.warnDraftTranslation' : 'trash.restoreDialog.warnDraft'
  if (comesBack.value === 'unknown') return translation ? 'trash.restoreDialog.warnSteppedTranslation' : 'trash.restoreDialog.warnStepped'
  return translation ? 'trash.restoreDialog.warnTranslation' : 'trash.restoreDialog.warn'
})
const rowStatus = computed(() => ({ live: 'trash.restoreDialog.status', draft: 'trash.restoreDialog.statusDraft', unknown: 'trash.restoreDialog.statusStepped' } as const)[comesBack.value])
const more = computed(() => Math.max(0, rowCount.value - PREVIEW))
const rows = computed<TrashListRow[]>(() => {
  const status = mode.value === 'restore' ? { text: t(rowStatus.value), icon: 'globe' as const, tone: 'warning' as const } : undefined
  return (props.state?.rows ?? []).slice(0, PREVIEW).map((row) => ({ id: row.id, name: row.name, meta: row.locales.join(', ') || undefined, status }))
})
const problemRows = computed<TrashListRow[]>(() => (props.state?.problems ?? []).map((problem) => ({
  id: problem.id,
  name: problem.name,
  message: problem.text,
  lines: problem.lines,
  ...(problem.fix === undefined ? {} : { fix: problem.fix }),
  tone: 'warning',
  status: { text: problem.partial ? t('trash.problems.partial') : t('trash.problems.notRestored'), icon: 'triangle-alert', tone: 'warning' },
  ...(problem.holder === undefined ? {} : { holder: problem.holder }),
})))
const stopLabel = computed(() => (props.state?.stoppable ? t('media.remove.stop') : t('common.cancel')))
const progress = computed(() => props.state?.progress ?? null)
const progressText = computed(() => (mode.value === 'empty' || !progress.value ? t('trash.emptying') : t('trash.progress', { done: progress.value.done, total: progress.value.total })))
const confirmLabel = computed(() => (mode.value === 'restore' ? t(comesBack.value === 'draft' ? 'trash.restoreAsDraft' : 'trash.restore') : mode.value === 'empty' ? t('trash.emptyAll') : t('trash.purge')))
</script>

<template>
  <KestrelUiDialog :open="open" :title="title" :locked="busy && !state?.stoppable" @update:open="(v) => { if (!v) emit('cancel') }">
    <div v-if="state" class="ui-dialog__stack collection-trash-dialog__stack">
      <template v-if="state.mode === 'problems'">
        <p v-if="state.restored > 0 && !state.gaps" class="collection-trash-dialog__done"><KestrelUiIcon name="circle-check" :size="16" />{{ countMessage(t, 'trash.problems.restored', state.restored) }}</p>
        <div v-if="state.gaps" class="collection-trash-dialog__offline"><KestrelUiIcon name="triangle-alert" :size="16" /><KestrelUiFailureLines :cause="state.gaps.message" :fix="state.gaps.fix" /></div>
        <p v-else-if="state.offline > 0" class="collection-trash-dialog__offline"><KestrelUiIcon name="triangle-alert" :size="16" />{{ countMessage(t, 'trash.problems.offline', state.offline) }}</p>
        <p>{{ none ? t('trash.problems.ledeNone') : t('trash.problems.lede') }}</p>
        <KestrelCollectionTrashRows :rows="problemRows" />
        <p>{{ onlyServerErrors ? t('trash.problems.stayServer') : t('trash.problems.stay') }}</p>
      </template>
      <template v-else-if="state.mode === 'restore'">
        <KestrelUiAlert variant="warning">
          <p>{{ countMessage(t, warnKey, rowCount) }}</p>
        </KestrelUiAlert>
        <KestrelCollectionTrashRows :rows="rows" />
        <p v-if="more > 0" class="collection-trash-dialog__more">{{ t('trash.dialog.more', { n: more }) }}</p>
        <p v-if="state.restored > 0" class="collection-trash-dialog__done"><KestrelUiIcon name="circle-check" :size="16" />{{ countMessage(t, 'trash.restoreDialog.already', state.restored) }}</p>
      </template>
      <template v-else-if="state.mode === 'outcome' && outcome">
        <KestrelUiAlert v-if="outcome.failure" variant="error"><KestrelUiMessageLines :text="outcome.failure" /></KestrelUiAlert>
        <KestrelUiAlert v-else variant="info"><p>{{ t('trash.purgeStopped') }}</p></KestrelUiAlert>
        <p>{{ t('trash.outcome.counts', { purged: outcome.purged, total: state.total, remaining: outcome.remaining }) }}</p>
      </template>
      <template v-else>
        <KestrelUiLoadingText v-if="running">{{ progressText }}</KestrelUiLoadingText>
        <KestrelUiAlert variant="warning">
          <p>{{ state.mode === 'empty' ? (state.total === 1 ? t('trash.dialog.emptyWarnOne') : t('trash.dialog.emptyWarn', { n: state.total })) : rowCount === 1 ? t('trash.dialog.purgeWarnOne') : t('trash.dialog.purgeWarn') }}</p>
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
        <KestrelUiButton :variant="mode === 'restore' ? 'primary' : 'danger-primary'" :loading="busy" :disabled="busy" @click="emit('confirm')">{{ confirmLabel }}</KestrelUiButton>
      </template>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.collection-trash-dialog__done {
  display: flex;
  align-items: center;
  gap: var(--k-space-6);
  color: var(--k-success-text);
}
.collection-trash-dialog__offline {
  display: flex;
  align-items: flex-start;
  gap: var(--k-space-6);
}
.collection-trash-dialog__more { margin: 0; color: var(--k-text-secondary); }
:deep(p) { margin: 0; }
:deep(p + p) { margin-block-start: var(--k-space-6); }
</style>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .ui-dialog__content:has(.collection-trash-dialog__stack) .ui-dialog__title {
  hyphens: auto;
  overflow-wrap: break-word;
}
</style>
