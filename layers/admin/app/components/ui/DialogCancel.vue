<script setup lang="ts">
import { ref } from 'vue'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ label?: string; alone?: boolean; disabled?: boolean }>()
const emit = defineEmits<{ cancel: [] }>()

const { t } = useT()

const button = ref<{ focus: () => void } | null>(null)
defineExpose({ focus: () => button.value?.focus() })
</script>

<template>
  <KestrelUiButton
    ref="button"
    class="ui-dialog-cancel"
    data-dialog-cancel
    :variant="alone ? 'secondary' : 'ghost'"
    :disabled="disabled"
    @click="emit('cancel')"
    >{{ label ?? t('common.cancel') }}</KestrelUiButton
  >
</template>

<style lang="scss" scoped>
.ui-dialog-cancel:not(:last-child) {
  margin-block-end: var(--k-space-2);
}

@media (min-width: 40rem) {
  .ui-dialog-cancel:not(:last-child) {
    margin-block-end: 0;
    margin-inline-end: var(--k-space-2);
  }
}
</style>
