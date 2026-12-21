<script setup lang="ts">
import { computed } from 'vue'
import type { TrashDialogState } from '../composables/useCollectionTrash'
import { useT } from '#kestrel-admin/composables/useT'

const PREVIEW = 8
const props = defineProps<{ state: TrashDialogState | null, busy: boolean }>()
const emit = defineEmits<{ confirm: [], cancel: [] }>()

const { t } = useT()
const open = computed(() => props.state !== null)
const mode = computed(() => props.state?.mode ?? 'purge')
const title = computed(() => {
  if (mode.value === 'problems') return t('trash.problems.title')
  if (mode.value === 'empty') return t('trash.dialog.emptyTitle')
  return props.state?.rows.length === 1 ? t('trash.dialog.purgeTitleNamed', { name: props.state.rows[0]?.name ?? '' }) : t('trash.dialog.purgeTitle', { n: props.state?.rows.length ?? 0 })
})
const shown = computed(() => props.state?.rows.slice(0, PREVIEW) ?? [])
const more = computed(() => Math.max(0, (props.state?.rows.length ?? 0) - PREVIEW))
const stopLabel = computed(() => (props.state?.stoppable ? t('media.remove.stop') : t('common.cancel')))
const progress = computed(() => props.state?.progress ?? null)
</script>

<template>
  <KestrelUiDialog :open="open" :title="title" @update:open="(v) => { if (!v) emit('cancel') }">
    <div v-if="state" class="ui-dialog__stack">
      <template v-if="state.mode === 'problems'">
        <p>{{ t('trash.problems.lede') }}</p>
        <ul class="collection-trash-dialog__list">
          <li v-for="problem in state.problems" :key="problem.id">
            <strong>{{ problem.name }}</strong>
            <span class="collection-trash-dialog__why">{{ problem.text }}</span>
            <span v-for="line in problem.lines" :key="line" class="collection-trash-dialog__why">{{ line }}</span>
          </li>
        </ul>
        <p>{{ t('trash.problems.stay') }}</p>
      </template>
      <template v-else>
        <KestrelUiAlert variant="warning">
          <p>{{ state.mode === 'empty' ? t('trash.dialog.emptyWarn', { n: state.total }) : t('trash.dialog.purgeWarn') }}</p>
          <p>{{ t('trash.dialog.history') }}</p>
        </KestrelUiAlert>
        <ul v-if="state.mode === 'purge'" class="collection-trash-dialog__list">
          <li v-for="row in shown" :key="row.id">
            <strong>{{ row.name }}</strong>
            <span v-if="row.locales.length" class="collection-trash-dialog__why">{{ row.locales.join(', ') }}</span>
          </li>
          <li v-if="more > 0">{{ t('trash.dialog.more', { n: more }) }}</li>
        </ul>
        <p v-if="progress" class="collection-trash-dialog__progress">{{ t('media.remove.progressText', { done: progress.done, total: progress.total }) }}</p>
        <KestrelUiAlert v-if="state.failure" variant="error"><KestrelUiMessageLines :text="state.failure" /></KestrelUiAlert>
      </template>
    </div>
    <template #footer>
      <template v-if="state?.mode === 'problems' || state?.finished">
        <KestrelUiButton variant="secondary" @click="emit('cancel')">{{ t('list.close') }}</KestrelUiButton>
      </template>
      <template v-else>
        <KestrelUiButton variant="ghost" :disabled="busy && !state?.stoppable" @click="emit('cancel')">{{ stopLabel }}</KestrelUiButton>
        <KestrelUiButton variant="danger-primary" :disabled="busy" @click="emit('confirm')">{{ state?.mode === 'empty' ? t('trash.emptyAll') : t('trash.purge') }}</KestrelUiButton>
      </template>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.collection-trash-dialog__list {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  margin: 0;
  padding-inline-start: var(--k-space-12);
}
.collection-trash-dialog__why {
  display: block;
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
.collection-trash-dialog__progress { margin: 0; color: var(--k-text-secondary); }
:deep(p) { margin: 0; }
:deep(p + p) { margin-block-start: var(--k-space-6); }
</style>
