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
    <span class="session-notice__body">
      <span>{{ text }}</span>
      <KestrelUiButton to="/admin/login" target="_blank" rel="noopener" variant="secondary" size="sm" icon="external-link">{{ t('session.signInNewTab') }}</KestrelUiButton>
    </span>
  </KestrelUiAlert>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .session-notice__body {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--k-space-6);
  }
}
</style>
