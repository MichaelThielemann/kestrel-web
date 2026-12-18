<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const { isLoading } = useLoadingIndicator({ throttle: 200 })
</script>

<template>
  <KestrelUiProgress v-if="isLoading" class="admin-progress" size="sm" :label="t('a11y.pageLoading')" />
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .admin-progress {
  position: fixed;
  inset-block-start: 0;
  inset-inline: 0;
  z-index: var(--k-z-dropdown);
  border-radius: 0;
  pointer-events: none;
}
</style>
