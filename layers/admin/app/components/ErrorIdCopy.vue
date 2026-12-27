<script setup lang="ts">
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { useT } from '#kestrel-admin/composables/useT'

withDefaults(defineProps<{ id: string; variant?: 'icon' | 'ghost'; size?: 'sm' | 'md' }>(), {
  variant: 'icon',
  size: 'md',
})

const { t } = useT()
const { copy } = useClipboardCopy('error.idCopied', 'error.idCopyFailed')
</script>

<template>
  <KestrelUiTooltip>
    <KestrelUiButton
      :variant="variant"
      :size="size"
      icon="copy"
      :aria-label="t('error.idCopy', { id })"
      @click="copy(id)"
    />
    <template #content>{{ t('error.idCopy', { id }) }}</template>
  </KestrelUiTooltip>
</template>
