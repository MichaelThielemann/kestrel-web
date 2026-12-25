<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ open: boolean, upload: string, chosen: string }>()
const emit = defineEmits<{ keep: [], replace: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiDialog :open="open" :title="t('transfer.replaceUpload.title')" :description="`${upload} ${t('transfer.replaceUpload.text', { name: chosen })}`" @update:open="(value) => { if (!value) emit('keep') }">
    <template #footer>
      <KestrelUiButton variant="ghost" @click="emit('keep')">{{ t('transfer.replaceUpload.keep') }}</KestrelUiButton>
      <KestrelUiButton variant="danger-primary" @click="emit('replace')">{{ t('transfer.replaceUpload.confirm') }}</KestrelUiButton>
    </template>
  </KestrelUiDialog>
</template>
