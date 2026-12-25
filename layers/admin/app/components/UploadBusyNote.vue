<script setup lang="ts">
import { busyRetryText, type BusyRetry } from '../utils/busy-retry'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ retry: BusyRetry | null }>()
const { t } = useT()
</script>

<template>
  <KestrelUiLiveStatus :message="retry ? t('upload.busy.notice') : ''" />
  <KestrelUiNoteLine v-if="retry" tone="info" icon="clock" aria-hidden="true" data-test="upload-busy">{{ t('upload.busy.status') }}. {{ busyRetryText(t, retry) }}</KestrelUiNoteLine>
</template>
