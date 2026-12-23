<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ text: string }>()
const { t } = useT()
</script>

<template>
  <p class="fix-note"><span class="fix-note__label">{{ t('common.fix') }}</span> {{ text }}</p>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .fix-note {
    margin: 0;
    color: var(--k-text);

    &__label {
      margin-inline-end: var(--k-space-4);
      color: var(--k-text-secondary);
      font-weight: var(--k-weight-semibold);
    }
  }
}
</style>
