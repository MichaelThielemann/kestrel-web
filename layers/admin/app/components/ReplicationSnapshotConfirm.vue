<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ open: boolean, busy: boolean }>()
const emit = defineEmits<{ cancel: [], confirm: [] }>()

const { t } = useT()
</script>

<template>
  <KestrelUiDialog :open="open" :title="t('replication.snapshotConfirmTitle')" :locked="busy" @update:open="(v) => { if (!v) emit('cancel') }">
    <p>{{ t('replication.snapshotPriority') }}</p>
    <template #footer>
      <KestrelUiDialogCancel :disabled="busy" @cancel="emit('cancel')" />
      <KestrelUiButton variant="danger-primary" :loading="busy" @click="emit('confirm')">
        {{ t('replication.snapshotNow') }}
      </KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>
