<script setup lang="ts">
import type { MoveOutcome } from '#kestrel-admin/composables/useMediaMove'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ outcome: MoveOutcome | null; busy: boolean }>()
const emit = defineEmits<{ retry: []; close: []; openerGone: [event: Event] }>()

const { t } = useT()
</script>

<template>
  <KestrelUiDialog
    :open="outcome !== null"
    nested
    :title="outcome?.title ?? ''"
    :locked="busy"
    @update:open="
      (is) => {
        if (!is) emit('close')
      }
    "
    @opener-gone="emit('openerGone', $event)"
  >
    <div v-if="outcome" class="ui-dialog__stack">
      <KestrelUiAlert v-if="outcome.state" variant="warning" live="off"
        ><KestrelUiMessageLines :text="outcome.state"
      /></KestrelUiAlert>
      <KestrelBulkResult :rows="outcome.rows" :left="outcome.left" />
      <KestrelUiLiveStatus :message="outcome.spoken" />
    </div>
    <template #footer>
      <KestrelUiDialogCancel
        :alone="!outcome?.retry"
        :disabled="busy"
        :label="t('common.close')"
        @cancel="emit('close')"
      />
      <KestrelUiButton
        v-if="outcome?.retry"
        variant="primary"
        :icon="outcome.left.length ? undefined : 'rotate-cw'"
        :loading="busy"
        @click="emit('retry')"
        >{{ outcome.retry }}</KestrelUiButton
      >
    </template>
  </KestrelUiDialog>
</template>
