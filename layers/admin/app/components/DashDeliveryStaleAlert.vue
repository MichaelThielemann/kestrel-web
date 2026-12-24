<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { StaleStatus } from '#kestrel-admin/types/api'
import { staleCountText } from '../utils/stale-messages'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { noticeIcon } from '../utils/notice-icon'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()

const status = ref<StaleStatus | null>(null)
const notFound = ref(false)
const loadError = ref<DisplayText | null>(null)

try {
  status.value = await api<StaleStatus>(capabilities.route('pagesStaleStatus'))
} catch (e) {
  if (apiErrorCode(e) === 'NOT_FOUND') notFound.value = true
  else loadError.value = apiErrorDisplay(t, e, t('delivery.staleLoadError'))
}
</script>

<template>
  <p v-if="loadError" class="dash__alert dash__alert--error" role="alert">
    <KestrelUiIcon :name="noticeIcon.error" :size="16" />
    <KestrelUiMessageLines :text="loadError" />
  </p>
  <NuxtLink v-else-if="!notFound && status && status.failed > 0" to="/admin/system?tab=delivery" class="dash__alert">
    <KestrelUiIcon :name="noticeIcon.warning" :size="16" />
    <span>{{ staleCountText(t, 'dashboardFailed', status.failed) }}</span>
  </NuxtLink>
</template>
