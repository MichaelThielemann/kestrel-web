<script setup lang="ts">
import type { EventDeliveryStatus } from '#kestrel-admin/types/api'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { noticeIcon } from '../utils/notice-icon'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()

const status = ref<EventDeliveryStatus | null>(null)
const notFound = ref(false)
const loadError = ref<string | null>(null)

try {
  status.value = await api<EventDeliveryStatus>(capabilities.route('eventsDeliveryStatus'))
} catch (e) {
  if (apiErrorCode(e) === 'NOT_FOUND') notFound.value = true
  else loadError.value = apiErrorText(t, e, t('events.dashLoadError'))
}
</script>

<template>
  <p v-if="loadError" class="dash__alert dash__alert--error" role="alert">
    <KestrelUiIcon :name="noticeIcon.error" :size="16" />
    <span>{{ loadError }}</span>
  </p>
  <NuxtLink v-else-if="!notFound && status && status.dead > 0" to="/admin/system?tab=events" class="dash__alert">
    <KestrelUiIcon :name="noticeIcon.warning" :size="16" />
    <span>{{ t(`${status.scope === 'store' ? 'events.dashDead' : 'events.dashFailedInline'}_${status.dead === 1 ? 'one' : 'other'}`, { n: status.dead }) }}</span>
  </NuxtLink>
</template>
