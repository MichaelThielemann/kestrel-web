<script setup lang="ts">
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ value: string; name: string }>()

const { t } = useT()
const { copy } = useClipboardCopy('replication.note.copied', 'replication.note.copyFailed')
</script>

<template>
  <KestrelUiTooltip>
    <KestrelUiButton
      variant="icon"
      size="sm"
      icon="copy"
      :aria-label="t('replication.note.copy', { name })"
      @click="copy(value)"
    />
    <template #content>{{ t('replication.note.copy', { name }) }}</template>
  </KestrelUiTooltip>
</template>
