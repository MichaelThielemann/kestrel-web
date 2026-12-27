<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
</script>

<template>
  <div class="media-library__dropzone" aria-hidden="true">
    <span class="media-library__dropzone-card"
      ><KestrelUiIcon name="upload" :size="22" />{{ t('media.dropToUpload') }}</span
    >
  </div>
</template>

<style lang="scss" scoped>
.media-library__dropzone {
  position: absolute;
  inset: 0;
  z-index: var(--k-z-overlay);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--k-space-6);
  background: color-mix(in srgb, var(--k-accent-tint) 96%, transparent);
  border: var(--k-line-strong) dashed var(--k-accent);
  color: var(--k-text);
  font-size: var(--k-text-lg);
  line-height: var(--k-leading-lg);
  border-radius: var(--k-radius-md);
  pointer-events: none;
}
.media-library__dropzone-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--k-space-6);
  padding: var(--k-space-16) var(--k-space-24);
  background: var(--k-bg-surface);
  border-radius: var(--k-radius-md);
  box-shadow: var(--k-shadow-popover);
}
</style>
