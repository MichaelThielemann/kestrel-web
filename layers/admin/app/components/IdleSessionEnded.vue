<script setup lang="ts">
import { useIdleSessionEnded } from '#kestrel-admin/composables/useIdleSession'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const ended = useIdleSessionEnded()
</script>

<template>
  <div v-if="ended" class="idle-session-ended">
    <KestrelSessionExpiredNotice band :text="t('session.idle.endedNotice')" />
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
