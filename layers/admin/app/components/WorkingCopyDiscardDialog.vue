<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '../utils/display-text'

defineProps<{ open: boolean; busy: boolean; dirty: boolean; offline?: boolean; error?: DisplayText }>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiDialog
    :open="open"
    :title="t('workingCopy.discardTitle')"
    @update:open="
      (v) => {
        if (!v && !busy) emit('cancel')
      }
    "
  >
    <p class="working-copy-discard__body">
      {{ t(offline ? 'workingCopy.discardBodyOffline' : 'workingCopy.discardBody') }}
    </p>
    <KestrelUiAlert v-if="dirty" variant="warning" class="working-copy-discard__alert">{{
      t('workingCopy.discardDirty')
    }}</KestrelUiAlert>
    <KestrelUiAlert v-if="error" variant="error" class="working-copy-discard__alert"
      ><KestrelUiMessageLines :text="error"
    /></KestrelUiAlert>
    <template #footer>
      <KestrelUiDialogCancel data-test="working-copy-discard-cancel" :disabled="busy" @cancel="emit('cancel')" />
      <KestrelUiButton
        variant="danger-primary"
        data-test="working-copy-discard-confirm"
        :loading="busy"
        @click="emit('confirm')"
        >{{ t('workingCopy.discard') }}</KestrelUiButton
      >
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.working-copy-discard__body {
  margin: 0;
}
.working-copy-discard__alert {
  margin-top: var(--k-space-8);
}
</style>
