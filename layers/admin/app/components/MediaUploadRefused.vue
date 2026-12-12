<script setup lang="ts">
import { computed } from 'vue'
import type { UploadRefusal } from '../composables/useMediaIntake'
import { useT } from '#kestrel-admin/composables/useT'

const SHOWN_NAMES = 5

const props = defineProps<{ refusal: UploadRefusal; types: string }>()
const emit = defineEmits<{ dismiss: [] }>()
const { t } = useT()

const names = computed(() => {
  const shown = props.refusal.names.slice(0, SHOWN_NAMES).join(', ')
  const rest = props.refusal.names.length - SHOWN_NAMES
  return rest > 0 ? `${shown} ${t('media.pick.uploadRefusedMore', { count: rest })}` : shown
})
</script>

<template>
  <KestrelUiAlert variant="warning" :live="refusal.quiet ? 'off' : 'auto'" class="media-upload-refused">
    <span class="media-upload-refused__row">
      <span class="media-upload-refused__text" data-test="media-upload-refused">{{ t('media.pick.uploadRefused', { types, names }) }}</span>
      <KestrelUiButton size="sm" variant="ghost" icon="x" :aria-label="t('toast.dismiss')" data-test="media-upload-refused-dismiss" @click="emit('dismiss')" />
    </span>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.ui-alert.media-upload-refused { padding: var(--space-1) var(--space-1) var(--space-1) var(--space-4); }
.media-upload-refused__row { display: flex; align-items: center; gap: var(--space-2); }
.media-upload-refused__text { flex: 1 1 auto; min-inline-size: 0; overflow-wrap: anywhere; }
</style>
