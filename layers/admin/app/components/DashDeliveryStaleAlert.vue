<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { staleCountText } from '../utils/stale-messages'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useSystemAttention } from '#kestrel-admin/composables/useSystemAttention'
import { noticeIcon } from '../utils/notice-icon'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const attention = useSystemAttention()

const status = computed(() => attention.answer('delivery'))
const loadError = ref<DisplayText | null>(null)

const outcome = await attention.read('delivery')
if (!outcome.ok && outcome.error !== null && apiErrorCode(outcome.error) !== 'NOT_FOUND')
  loadError.value = apiErrorDisplay(t, outcome.error, t('delivery.staleLoadError'))
</script>

<template>
  <KestrelUiAlert v-if="loadError" variant="error" band><KestrelUiMessageLines :text="loadError" /></KestrelUiAlert>
  <NuxtLink v-else-if="status && status.failed > 0" to="/admin/system?tab=delivery" class="dash__alert">
    <KestrelUiIcon :name="noticeIcon.warning" :size="16" />
    <span class="dash__title"
      >{{ staleCountText(t, 'dashboardFailed', status.failed) }}<KestrelUiIcon name="chevron-right" :size="14"
    /></span>
  </NuxtLink>
</template>
