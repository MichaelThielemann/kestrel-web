<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

withDefaults(defineProps<{ fix: string, as?: 'p' | 'span' }>(), { as: 'p' })

const { t } = useT()
</script>

<template>
  <component :is="as" class="fix-line">
    <span>{{ t('fix.label') }}:</span>{{ ' ' }}<KestrelInlineCodeText :text="fix" />
  </component>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} .fix-line {
  display: block;
  margin: 0;
  color: var(--k-text-secondary);
  font-weight: var(--k-weight-regular);
}
</style>
