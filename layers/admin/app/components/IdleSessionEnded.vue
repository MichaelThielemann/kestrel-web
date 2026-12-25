<script setup lang="ts">
import { computed } from 'vue'
import { sessionExpiredParts } from '../utils/api-failure'
import { useIdleSessionEnded } from '#kestrel-admin/composables/useIdleSession'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const ended = useIdleSessionEnded()
const text = computed(() => {
  const expired = sessionExpiredParts(t)
  return { ...expired, message: `${expired.message} ${t('session.idle.endedNotice')}`, fix: t('session.idle.endedFix') }
})
</script>

<template>
  <div v-if="ended" class="idle-session-ended">
    <KestrelSessionExpiredNotice band :text="text" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .admin__main > .idle-session-ended {
    flex: 0 0 auto;
  }
}
</style>
