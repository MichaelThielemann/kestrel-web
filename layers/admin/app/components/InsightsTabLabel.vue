<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ label: string, count?: number }>()
const { t } = useT()
</script>

<template>
  {{ label }}
  <template v-if="count">
    <KestrelUiBadge variant="counter" aria-hidden="true">{{ count }}</KestrelUiBadge>
    <span class="insights-tab-count">{{ t('insights.config.tabCount', { count }) }}</span>
  </template>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} .insights-tab-count {
  @include mixins.sr-only;
}
</style>
