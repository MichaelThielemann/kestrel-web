<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ name: string; label?: string; disabled?: boolean }>()
const emit = defineEmits<{ remove: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiButton
    size="sm"
    variant="secondary"
    class="ui-hint-remove"
    :aria-label="label ? `${label}: ${name}` : t('hint.removeNamed', { name })"
    :disabled="disabled"
    @click="emit('remove')"
    >{{ label ?? t('hint.remove') }}</KestrelUiButton
  >
</template>
