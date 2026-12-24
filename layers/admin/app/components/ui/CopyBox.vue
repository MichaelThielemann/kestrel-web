<script setup lang="ts">
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'

const props = defineProps<{ text: string, copyLabel: string }>()

const { copy } = useClipboardCopy('reason.serverMessageCopied', 'reason.serverMessageCopyFailed')
</script>

<template>
  <div class="ui-copy-box">
    <KestrelUiCode class="ui-copy-box__text" lang="en" plain>{{ text }}</KestrelUiCode>
    <KestrelUiTooltip>
      <KestrelUiButton variant="icon" size="sm" icon="copy" :aria-label="copyLabel" @click="copy(props.text)" />
      <template #content>{{ copyLabel }}</template>
    </KestrelUiTooltip>
  </div>
</template>

<style lang="scss">
@use '../../assets/scss/scope' as *;

#{$root} .ui-copy-box {
  display: flex;
  align-items: flex-start;
  gap: var(--k-space-6);
  margin-top: var(--k-space-6);
  padding: var(--k-space-6) var(--k-space-8);
  border: var(--k-line) solid var(--k-border);
  border-radius: var(--k-radius-sm);
  background: var(--k-bg-surface);
  text-align: start;
}

#{$root} .ui-copy-box .ui-copy-box__text {
  flex: 1 1 auto;
  min-width: 0;
  padding-block: calc((var(--k-h-control-sm) - var(--k-leading-sm)) / 2);
  hyphens: manual;
  overflow-wrap: anywhere;
  color: var(--k-text-secondary);
  font-size: var(--k-text-sm);
  line-height: var(--k-leading-sm);
}
</style>
