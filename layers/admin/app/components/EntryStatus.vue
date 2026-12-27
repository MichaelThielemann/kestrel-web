<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ live: boolean; copy: boolean }>()
const { t } = useT()
</script>

<template>
  <span class="entry-status">
    <slot />
    <KestrelUiBadge v-if="copy" dot :variant="live ? 'info' : 'warning'" data-test="working-copy-badge">{{
      t('workingCopy.badge')
    }}</KestrelUiBadge>
  </span>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .entry-status {
    display: flex;
    align-items: center;
    gap: var(--k-space-4);
  }
}
</style>
