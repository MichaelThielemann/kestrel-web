<script setup lang="ts">
import { ref, watch } from 'vue'
import { busyRetryText, type BusyRetry } from '../utils/busy-retry'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ retry: BusyRetry | null }>()
const { t } = useT()

const repeated = ref(false)
watch(
  () => props.retry,
  (retry) => {
    if (retry) repeated.value = true
  },
  { immediate: true },
)
</script>

<template>
  <KestrelUiLiveStatus :message="repeated ? t('upload.busy.notice') : ''" />
  <KestrelUiNoteLine
    v-if="retry"
    tone="info"
    :icon="retry.waiting ? 'clock' : 'upload'"
    as="div"
    aria-hidden="true"
    data-test="upload-busy"
  >
    <div>{{ t(retry.waiting ? 'upload.busy.status' : 'media.upload.uploading') }}</div>
    <div>{{ busyRetryText(t, retry) }}</div>
  </KestrelUiNoteLine>
</template>
