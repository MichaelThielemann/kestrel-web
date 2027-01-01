<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ busy: boolean; again?: boolean }>()
const emit = defineEmits<{ recheck: []; focusLost: [] }>()
const { t } = useT()
const root = useTemplateRef<HTMLElement>('root')

onBeforeUnmount(() => {
  if (root.value?.contains(document.activeElement)) emit('focusLost')
})
</script>

<template>
  <div ref="root">
    <KestrelUiButton
      type="button"
      size="sm"
      variant="secondary"
      icon="rotate-cw"
      :loading="busy"
      @click="emit('recheck')"
      >{{ t(again ? 'editorStatus.delivery.checkAgain' : 'common.retry') }}</KestrelUiButton
    >
  </div>
</template>
