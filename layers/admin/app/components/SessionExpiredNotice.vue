<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'
import { sessionExpiredParts } from '../utils/api-failure'
import type { DisplayText } from '../utils/display-text'

defineProps<{
  text?: DisplayText
  band?: boolean
}>()

const { t } = useT()
</script>

<template>
  <KestrelUiAlert variant="warning" class="session-notice" :band="band">
    <KestrelUiMessageLines :text="text ?? sessionExpiredParts(t)" />
    <template #actions
      ><KestrelUiButton
        to="/admin/login"
        target="_blank"
        rel="noopener"
        variant="secondary"
        size="sm"
        icon="external-link"
        >{{ t('session.signInNewTab') }}</KestrelUiButton
      ></template
    >
  </KestrelUiAlert>
</template>
