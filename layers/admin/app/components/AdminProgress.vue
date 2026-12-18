<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const { isLoading, progress } = useLoadingIndicator({ throttle: 200 })
</script>

<template>
  <div
    v-if="isLoading"
    class="admin-progress"
    role="progressbar"
    :aria-label="t('a11y.pageLoading')"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="Math.round(progress)"
  >
    <span class="admin-progress__bar" :style="{ transform: `scaleX(${progress / 100})` }" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .admin-progress {
  position: fixed;
  inset-block-start: 0;
  inset-inline: 0;
  z-index: 20;
  block-size: 2px;
  pointer-events: none;

  &__bar {
    display: block;
    block-size: 100%;
    background: var(--k-accent);
    transform-origin: left center;
    transition: transform var(--k-duration) linear;

    @media (prefers-reduced-motion: reduce) {
      transition: none;
    }
  }
}
</style>
