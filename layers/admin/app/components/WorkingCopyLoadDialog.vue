<script setup lang="ts">
import { ref } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ confirm: []; cancel: [] }>()
const { t } = useT()

const keep = ref<{ focus: () => void } | null>(null)
function focusKeep(e: Event) {
  e.preventDefault()
  keep.value?.focus()
}
</script>

<template>
  <KestrelUiDialog
    :open="open"
    :title="t('workingCopy.loadTitle')"
    :description="t('workingCopy.loadDirty')"
    @update:open="
      (v) => {
        if (!v) emit('cancel')
      }
    "
    @open-auto-focus="focusKeep"
  >
    <template #footer>
      <KestrelUiDialogCancel
        ref="keep"
        data-test="working-copy-load-cancel"
        :label="t('ask.changes.keep')"
        @cancel="emit('cancel')"
      />
      <KestrelUiButton variant="danger-primary" data-test="working-copy-load-confirm" @click="emit('confirm')">{{
        t('workingCopy.load')
      }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>
