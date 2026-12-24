<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  text: string
  band?: boolean
}>()

const { t } = useT()
</script>

<template>
  <KestrelUiAlert variant="warning" class="session-notice" :band="band">
    {{ text }}
    <template #actions><KestrelUiButton to="/admin/login" target="_blank" rel="noopener" variant="secondary" size="sm" icon="external-link">{{ t('session.signInNewTab') }}</KestrelUiButton></template>
  </KestrelUiAlert>
</template>
