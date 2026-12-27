<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useSystemAttention } from '#kestrel-admin/composables/useSystemAttention'
import { useT } from '#kestrel-admin/composables/useT'
import { noticeIcon } from '../utils/notice-icon'
import { pluralRule } from '../utils/validation-text'

const { t, lang } = useT()
const attention = useSystemAttention()

const pending = computed(() => attention.answer('migrations')?.pending.length ?? 0)
const loadError = ref<DisplayText | null>(null)

const outcome = await attention.read('migrations')
if (!outcome.ok && outcome.error !== null && apiErrorCode(outcome.error) !== 'NOT_FOUND')
  loadError.value = apiErrorDisplay(t, outcome.error, t('migrations.loadError'))
</script>

<template>
  <KestrelUiAlert v-if="loadError" variant="error" band><KestrelUiMessageLines :text="loadError" /></KestrelUiAlert>
  <NuxtLink v-else-if="pending > 0" to="/admin/system?tab=migrations" class="dash__alert">
    <KestrelUiIcon :name="noticeIcon.warning" :size="16" />
    <span class="dash__title"
      >{{ t(`migrations.dashPending_${pluralRule(lang, pending)}`, { n: pending })
      }}<KestrelUiIcon name="chevron-right" :size="14"
    /></span>
  </NuxtLink>
</template>
