<script setup lang="ts">
import type { WorkingCopyState } from '../utils/working-copy'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ state: WorkingCopyState, canWrite: boolean }>()
const { t } = useT()

const kind = computed<'blocked' | 'leftover' | 'pending' | 'live' | null>(() => {
  const { live, pending, blocked } = props.state
  if (pending && live && blocked === 'sameActor') return 'blocked'
  if (pending && !live) return 'leftover'
  if (pending) return 'pending'
  return live && props.canWrite ? 'live' : null
})
const text = computed(() => {
  if (kind.value === 'blocked') return t('workingCopy.notice.blocked')
  if (kind.value === 'leftover') return t('workingCopy.notice.leftover')
  if (kind.value === 'pending') return t(props.state.mine ? 'workingCopy.notice.own' : 'workingCopy.notice.other')
  return t('workingCopy.notice.live')
})
</script>

<template>
  <KestrelUiAlert v-if="kind" :variant="kind === 'blocked' || kind === 'leftover' ? 'warning' : 'info'" class="working-copy-notice" :data-kind="kind">
    <KestrelUiMessageLines :text="text" />
  </KestrelUiAlert>
</template>
