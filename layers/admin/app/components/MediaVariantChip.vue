<script setup lang="ts">
import { computed } from 'vue'
import type { IconName } from '#kestrel-admin/utils/icons'
import { useVariantChipText } from '#kestrel-admin/composables/useVariantChipText'

const props = defineProps<{ state: 'pending' | 'failed'; stalled?: boolean; done?: number; total?: number }>()

const modifier = computed(() => (props.state === 'pending' && props.stalled ? 'stalled' : props.state))
const icon = computed<IconName>(() => (props.state === 'failed' ? 'triangle-alert' : 'clock'))
const { fullText, shortText } = useVariantChipText(() => props)
</script>

<template>
  <span class="media-variant-chip" :class="`media-variant-chip--${modifier}`">
    <KestrelUiIcon :name="icon" :size="14" aria-hidden="true" />
    <span class="media-variant-chip__text" aria-hidden="true">{{ shortText }}</span>
    <span class="media-variant-chip__full">{{ fullText }}</span>
  </span>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .media-variant-chip {
    display: inline-flex;
    align-items: center;
    gap: var(--k-space-4);
    padding: 2px var(--k-space-4);
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-inverse);
    color: var(--k-on-inverse);
    font-size: var(--k-text-sm);
    font-weight: var(--k-weight-bold);
    line-height: var(--k-leading-sm);
    max-width: 100%;
  }

  .media-variant-chip__text {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .media-variant-chip__full {
    @include mixins.sr-only;
  }
}
</style>
