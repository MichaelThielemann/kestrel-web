<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

withDefaults(defineProps<{ fix: string; as?: 'p' | 'span'; lang?: string }>(), { as: 'p', lang: undefined })

const { t } = useT()
</script>

<template>
  <component :is="as" class="fix-line">
    <span class="fix-line__label">{{ t('fix.label') }}:</span>{{ ' '
    }}<span :lang="lang"><KestrelInlineCodeText :text="fix" /></span>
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

#{$root} .fix-line__label {
  font-weight: var(--k-weight-medium);
}
</style>
