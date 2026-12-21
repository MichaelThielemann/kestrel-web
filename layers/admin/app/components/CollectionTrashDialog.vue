<script setup lang="ts">
import { computed } from 'vue'
import type { TrashDialogState } from '../composables/useCollectionTrash'
import { countMessage } from '../utils/media-removal'
import type { TrashListRow } from '../utils/collection-trash'
import { useT } from '#kestrel-admin/composables/useT'

const PREVIEW = 8
const props = defineProps<{ state: TrashDialogState | null, busy: boolean }>()
const emit = defineEmits<{ confirm: [], cancel: [] }>()

const { t } = useT()
const open = computed(() => props.state !== null)
const mode = computed(() => props.state?.mode ?? 'purge')
const none = computed(() => props.state?.mode === 'problems' && props.state.restored === 0)
const rowCount = computed(() => props.state?.rows.length ?? 0)
const title = computed(() => {
  if (mode.value === 'problems') return none.value ? t('trash.problems.titleNone') : t('trash.problems.title')
  if (mode.value === 'empty') return t('trash.dialog.emptyTitle')
  if (mode.value === 'restore') return props.state?.total === 1 ? t('trash.restoreDialog.titleNamed', { name: props.state?.rows[0]?.name ?? '' }) : t('trash.restoreDialog.title', { n: props.state?.total ?? 0 })
  return rowCount.value === 1 ? t('trash.dialog.purgeTitleNamed', { name: props.state?.rows[0]?.name ?? '' }) : t('trash.dialog.purgeTitle', { n: rowCount.value })
})
const more = computed(() => Math.max(0, rowCount.value - PREVIEW))
const rows = computed<TrashListRow[]>(() => {
  const status = mode.value === 'restore' ? { text: t('trash.restoreDialog.status'), icon: 'globe' as const, tone: 'warning' as const } : undefined
  return (props.state?.rows ?? []).slice(0, PREVIEW).map((row) => ({ id: row.id, name: row.name, meta: row.locales.join(', ') || undefined, status }))
})
const problemRows = computed<TrashListRow[]>(() => (props.state?.problems ?? []).map((problem) => ({
  id: problem.id,
  name: problem.name,
  message: problem.text,
  lines: problem.lines,
  tone: 'warning',
  status: { text: problem.partial ? t('trash.problems.partial') : t('trash.problems.notRestored'), icon: 'triangle-alert', tone: 'warning' },
  ...(problem.holder === undefined ? {} : { holder: problem.holder }),
})))
const stopLabel = computed(() => (props.state?.stoppable ? t('media.remove.stop') : t('common.cancel')))
const progress = computed(() => props.state?.progress ?? null)
const confirmLabel = computed(() => (mode.value === 'restore' ? t('trash.restore') : mode.value === 'empty' ? t('trash.emptyAll') : t('trash.purge')))
</script>

<template>
  <KestrelUiDialog :open="open" :title="title" @update:open="(v) => { if (!v) emit('cancel') }">
    <div v-if="state" class="ui-dialog__stack">
      <template v-if="state.mode === 'problems'">
        <p v-if="state.restored > 0" class="collection-trash-dialog__done"><KestrelUiIcon name="circle-check" :size="16" />{{ countMessage(t, 'trash.problems.restored', state.restored) }}</p>
        <p>{{ none ? t('trash.problems.ledeNone') : t('trash.problems.lede') }}</p>
        <KestrelCollectionTrashRows :rows="problemRows" />
        <p>{{ t('trash.problems.stay') }}</p>
      </template>
      <template v-else-if="state.mode === 'restore'">
        <KestrelUiAlert variant="warning">
          <p>{{ countMessage(t, 'trash.restoreDialog.warn', rowCount) }}</p>
        </KestrelUiAlert>
        <KestrelCollectionTrashRows :rows="rows" />
        <p v-if="more > 0" class="collection-trash-dialog__more">{{ t('trash.dialog.more', { n: more }) }}</p>
        <p v-if="state.total > rowCount" class="collection-trash-dialog__more">{{ countMessage(t, 'trash.restoreDialog.others', state.total - rowCount) }}</p>
      </template>
      <template v-else>
        <KestrelUiAlert v-if="state.failure" variant="error"><KestrelUiMessageLines :text="state.failure" /></KestrelUiAlert>
        <KestrelUiAlert variant="warning">
          <p>{{ state.mode === 'empty' ? t('trash.dialog.emptyWarn', { n: state.total }) : t('trash.dialog.purgeWarn') }}</p>
          <p>{{ t('trash.dialog.history') }}</p>
        </KestrelUiAlert>
        <KestrelCollectionTrashRows v-if="state.mode === 'purge'" :rows="rows" />
        <p v-if="state.mode === 'purge' && more > 0" class="collection-trash-dialog__more">{{ t('trash.dialog.more', { n: more }) }}</p>
        <p v-if="progress" class="collection-trash-dialog__progress">{{ t('media.remove.progressText', { done: progress.done, total: progress.total }) }}</p>
      </template>
    </div>
    <template #footer>
      <template v-if="state?.mode === 'problems' || state?.finished">
        <KestrelUiButton variant="secondary" @click="emit('cancel')">{{ t('list.close') }}</KestrelUiButton>
      </template>
      <template v-else>
        <KestrelUiButton variant="ghost" :disabled="busy && !state?.stoppable" @click="emit('cancel')">{{ stopLabel }}</KestrelUiButton>
        <KestrelUiButton :variant="mode === 'restore' ? 'primary' : 'danger-primary'" :disabled="busy" @click="emit('confirm')">{{ confirmLabel }}</KestrelUiButton>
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
.collection-trash-dialog__more,
.collection-trash-dialog__progress { margin: 0; color: var(--k-text-secondary); }
:deep(p) { margin: 0; }
:deep(p + p) { margin-block-start: var(--k-space-6); }
</style>
