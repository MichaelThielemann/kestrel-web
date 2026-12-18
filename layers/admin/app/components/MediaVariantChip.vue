<script setup lang="ts">
import { computed } from 'vue'
import type { IconName } from '#kestrel-admin/utils/icons'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { canRetryVariants } from '#kestrel-admin/utils/variant-state'

const props = defineProps<{ state: 'pending' | 'failed'; stalled?: boolean; done?: number; total?: number }>()
const { t } = useT()
const capabilities = useCapabilities()

const modifier = computed(() => (props.state === 'pending' && props.stalled ? 'stalled' : props.state))
const icon = computed<IconName>(() => (props.state === 'failed' ? 'triangle-alert' : 'clock'))
const canRetry = computed(() => canRetryVariants(capabilities))
const fullText = computed(() => {
  if (props.state === 'failed') return t(canRetry.value ? 'media.tile.variantsFailedRetry' : 'media.tile.variantsFailedAsk')
  if (props.stalled) return t('media.tile.variantsStalled')
  return t('media.tile.variantsPending', { done: props.done ?? 0, total: props.total ?? 0 })
})
const shortText = computed(() => {
  if (props.state === 'failed') return t('media.tile.variantsFailedShort')
  if (props.stalled) return t('media.tile.variantsStalledShort')
  return `${props.done ?? 0}/${props.total ?? 0}`
})
</script>

<template>
  <span class="media-variant-chip" :class="`media-variant-chip--${modifier}`" :title="fullText">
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
