<script setup lang="ts">
import type { WorkingCopyState } from '../utils/working-copy'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ state: WorkingCopyState, canWrite: boolean, stateWord?: string }>()
const emit = defineEmits<{ load: [], discard: [] }>()
const { t } = useT()
const { formatDateTime } = useAdminFormat()

const kind = computed<'blocked' | 'leftover' | 'pending' | null>(() => {
  const { live, pending, mine, blocked } = props.state
  if (!pending) return null
  if (!live) return 'leftover'
  if (blocked === 'sameActor') return 'blocked'
  return mine ? null : 'pending'
})
function leftover(): string {
  const state = props.stateWord
  if (props.state.loaded) return t('workingCopy.notice.leftoverLoaded')
  if (props.state.equal) return state === undefined ? t('workingCopy.notice.leftoverEqual') : t('workingCopy.notice.leftoverEqualEntry', { state })
  const when = formatDateTime(props.state.savedAt ?? 0)
  return state === undefined ? t('workingCopy.notice.leftover', { when }) : t('workingCopy.notice.leftoverEntry', { state, when })
}
const text = computed(() => {
  if (kind.value === 'blocked') return t('workingCopy.notice.blocked')
  if (kind.value === 'leftover') return leftover()
  return t('workingCopy.notice.other')
})
</script>

<template>
  <KestrelUiAlert v-if="kind" :variant="kind === 'blocked' || (kind === 'leftover' && !state.equal) ? 'warning' : 'info'" class="working-copy-notice" :data-kind="kind">
    <KestrelUiMessageLines :text="text" />
    <div v-if="kind === 'leftover' && !state.loaded && (canWrite || state.canDiscard)" class="working-copy-notice__actions">
      <KestrelUiButton v-if="canWrite && !state.equal" type="button" variant="secondary" size="sm" icon="download" data-test="working-copy-load" @click="emit('load')">{{ t('workingCopy.load') }}</KestrelUiButton>
      <KestrelUiButton v-if="state.canDiscard" type="button" variant="secondary" size="sm" icon="trash" data-test="working-copy-drop" @click="emit('discard')">{{ t('workingCopy.drop') }}</KestrelUiButton>
    </div>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.working-copy-notice__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--k-space-6);
  margin-block-start: var(--k-space-6);
}
</style>
