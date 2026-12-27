<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ name: string; marked: boolean }>()
const emit = defineEmits<{ back: [] }>()

const { t } = useT()
</script>

<template>
  <div class="insights-row-name">
    <KestrelInsightsName :name="name" />
    <KestrelUiPlaceLink v-if="marked" class="insights-row-name__back" @go="emit('back')">{{
      t('insights.load.back')
    }}</KestrelUiPlaceLink>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .insights-row-name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--k-space-6) var(--k-space-12);
  min-inline-size: 0;

  &__back {
    margin-block: calc(-1 * var(--k-space-2));
    padding-block: var(--k-space-4);
    font-family: var(--k-font);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }
}
</style>
