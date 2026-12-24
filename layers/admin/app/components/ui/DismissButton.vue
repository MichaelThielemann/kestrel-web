<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ label?: string }>()
const emit = defineEmits<{ dismiss: [] }>()

const { t } = useT()
</script>

<template>
  <KestrelUiButton size="sm" variant="ghost" icon="x" :aria-label="label ?? t('toast.dismiss')" @click="emit('dismiss')" />
</template>
