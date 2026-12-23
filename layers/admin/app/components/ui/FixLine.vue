<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ fix: string }>()

const { t } = useT()
</script>

<template>
  <p class="fix-line">
    <span>{{ t('fix.label') }}:</span>{{ ' ' }}<KestrelInlineCodeText :text="fix" />
  </p>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} .fix-line {
  margin: 0;
  color: var(--k-text-secondary);
  font-weight: var(--k-weight-regular);
}
</style>
