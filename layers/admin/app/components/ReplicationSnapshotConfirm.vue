<script setup lang="ts">
import type { NewerGeneration } from '#kestrel-admin/actions/system'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ open: boolean; newer: NewerGeneration | null; refusals: number; busy: boolean }>()
const emit = defineEmits<{ cancel: []; confirm: [] }>()

const { t } = useT()
const { formatDateTimeZone } = useAdminFormat()

const TEXTS = {
  'other-process': ['replication.snapshotNewer.other-process', 'replication.snapshotCondition.other-process'],
  'placed-restore': ['replication.snapshotNewer.placed-restore', 'replication.snapshotCondition.placed-restore'],
  unknown: ['replication.snapshotNewer.unknown', 'replication.snapshotCondition.unknown'],
} as const

const texts = computed(() => {
  const origin = props.newer?.origin
  return TEXTS[origin === 'other-process' || origin === 'placed-restore' ? origin : 'unknown']
})

const UNREAD_MS = 1000
const locked = ref(false)
const cancelButton = ref<{ focus: () => void } | null>(null)
let unlockTimer: ReturnType<typeof setTimeout> | undefined

watch(
  () => [props.open, props.refusals] as const,
  async ([open, refusals]) => {
    clearTimeout(unlockTimer)
    locked.value = open && refusals > 0
    if (!locked.value) return
    unlockTimer = setTimeout(() => {
      locked.value = false
    }, UNREAD_MS)
    await nextTick()
    cancelButton.value?.focus()
  },
  { immediate: true },
)
onUnmounted(() => clearTimeout(unlockTimer))

function onOpenAutoFocus(e: Event) {
  if (props.refusals === 0) return
  e.preventDefault()
  cancelButton.value?.focus()
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    :title="t('replication.snapshotConfirmTitle')"
    :locked="busy"
    ignore-double-click
    @open-auto-focus="onOpenAutoFocus"
    @update:open="
      (v) => {
        if (!v) emit('cancel')
      }
    "
  >
    <template v-if="newer">
      <p v-if="refusals > 0">{{ t('replication.snapshotArrived') }}</p>
      <p>{{ t(texts[0], { at: formatDateTimeZone(newer.at) }) }}</p>
      <p>{{ t('replication.snapshotEffect') }}</p>
      <p>{{ t(texts[1]) }}</p>
    </template>
    <template #footer>
      <KestrelUiDialogCancel ref="cancelButton" :disabled="busy" @cancel="emit('cancel')" />
      <KestrelUiButton variant="danger-primary" :loading="busy" :disabled="locked" @click="emit('confirm')">
        {{ t('replication.snapshotNow') }}
      </KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style scoped lang="scss">
p + p {
  margin-block-start: var(--k-space-6);
}
</style>
