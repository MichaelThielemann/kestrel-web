<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
</script>

<template>
  <span class="media-alt-missing" data-test="media-alt-missing"><KestrelUiIcon name="triangle-alert" :size="12" aria-hidden="true" />{{ t('media.altMissing') }}</span>
</template>

<style lang="scss" scoped>
.media-alt-missing {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  max-inline-size: 100%;
  gap: var(--k-space-6);
  min-block-size: var(--k-h-status);
  padding: 0 var(--k-space-8);
  border-radius: var(--k-radius-sm);
  background: var(--k-warning-tint);
  color: var(--k-warning-text);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
  font-weight: var(--k-weight-medium);
}
</style>
