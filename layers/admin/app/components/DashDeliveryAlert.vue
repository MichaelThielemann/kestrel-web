<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { EventDeliveryStatus } from '#kestrel-admin/types/api'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { noticeIcon } from '../utils/notice-icon'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '../utils/validation-text'

const { t, lang } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()

const status = ref<EventDeliveryStatus | null>(null)

function deadText(s: EventDeliveryStatus): string {
  const one = pluralRule(lang.value, s.dead) === 'one'
  if (s.scope === 'store') return t(one ? 'events.dashDead_one' : 'events.dashDead_other', { n: s.dead })
  return t(one ? 'events.dashFailedInline_one' : 'events.dashFailedInline_other', { n: s.dead })
}
const notFound = ref(false)
const loadError = ref<DisplayText | null>(null)

try {
  status.value = await api<EventDeliveryStatus>(capabilities.route('eventsDeliveryStatus'))
} catch (e) {
  if (apiErrorCode(e) === 'NOT_FOUND') notFound.value = true
  else loadError.value = apiErrorDisplay(t, e, t('events.dashLoadError'))
}
</script>

<template>
  <p v-if="loadError" class="dash__alert dash__alert--error" role="alert">
    <KestrelUiIcon :name="noticeIcon.error" :size="16" />
    <KestrelUiMessageLines :text="loadError" />
  </p>
  <NuxtLink v-else-if="!notFound && status && status.dead > 0" to="/admin/system?tab=events" class="dash__alert">
    <KestrelUiIcon :name="noticeIcon.warning" :size="16" />
    <span>{{ deadText(status) }}</span>
  </NuxtLink>
</template>
