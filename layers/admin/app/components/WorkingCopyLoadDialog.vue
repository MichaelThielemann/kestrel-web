<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ confirm: [], cancel: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiDialog :open="open" :title="t('workingCopy.loadTitle')" @update:open="(v) => { if (!v) emit('cancel') }">
    <p class="working-copy-load__body">{{ t('workingCopy.loadDirty') }}</p>
    <template #footer>
      <KestrelUiButton variant="ghost" data-test="working-copy-load-cancel" @click="emit('cancel')">{{ t('common.cancel') }}</KestrelUiButton>
      <KestrelUiButton variant="danger-primary" data-test="working-copy-load-confirm" @click="emit('confirm')">{{ t('workingCopy.load') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>

<style lang="scss" scoped>
.working-copy-load__body { margin: 0; }
</style>
