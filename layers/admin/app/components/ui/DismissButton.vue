<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

withDefaults(defineProps<{ label?: string; variant?: 'ghost' | 'icon' }>(), { label: undefined, variant: 'ghost' })
const emit = defineEmits<{ dismiss: [] }>()

const { t } = useT()
</script>

<template>
  <KestrelUiButton
    size="sm"
    :variant="variant"
    icon="x"
    :aria-label="label ?? t('toast.dismiss')"
    @click="emit('dismiss')"
  />
</template>
