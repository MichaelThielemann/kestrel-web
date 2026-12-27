<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { EventDeliveryStatus } from '#kestrel-admin/types/api'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useSystemAttention } from '#kestrel-admin/composables/useSystemAttention'
import { noticeIcon } from '../utils/notice-icon'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '../utils/validation-text'

const { t, lang } = useT()
const attention = useSystemAttention()
const status = computed(() => attention.answer('events'))

function deadText(s: EventDeliveryStatus): string {
  const one = pluralRule(lang.value, s.dead) === 'one'
  if (s.scope === 'store') return t(one ? 'events.dashDead_one' : 'events.dashDead_other', { n: s.dead })
  return t(one ? 'events.dashFailedInline_one' : 'events.dashFailedInline_other', { n: s.dead })
}
const loadError = ref<DisplayText | null>(null)

const outcome = await attention.read('events')
if (!outcome.ok && outcome.error !== null && apiErrorCode(outcome.error) !== 'NOT_FOUND')
  loadError.value = apiErrorDisplay(t, outcome.error, t('events.dashLoadError'))
</script>

<template>
  <KestrelUiAlert v-if="loadError" variant="error" band><KestrelUiMessageLines :text="loadError" /></KestrelUiAlert>
  <NuxtLink v-else-if="status && status.dead > 0" to="/admin/system?tab=events" class="dash__alert">
    <KestrelUiIcon :name="noticeIcon.warning" :size="16" />
    <span class="dash__title">{{ deadText(status) }}<KestrelUiIcon name="chevron-right" :size="14" /></span>
  </NuxtLink>
</template>
