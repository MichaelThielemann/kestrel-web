<script setup lang="ts">
import { ref } from 'vue'
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { useScrollStop } from '../../composables/useScrollStop'

const props = defineProps<{ text: string; copyLabel?: string; value?: string; copyText?: string }>()

const box = ref<HTMLElement | null>(null)
const needsStop = useScrollStop(box)

const { copy } = useClipboardCopy(
  props.value ? 'copyBox.valueCopied' : 'reason.serverMessageCopied',
  props.value ? 'copyBox.valueCopyFailed' : 'reason.serverMessageCopyFailed',
)
</script>

<template>
  <div class="ui-copy-box">
    <p
      v-if="value !== undefined"
      ref="box"
      :tabindex="needsStop ? 0 : undefined"
      :role="needsStop ? 'region' : undefined"
      :aria-label="needsStop ? value : undefined"
      class="ui-copy-box__text ui-copy-box__text--value"
    >
      {{ text }}
    </p>
    <KestrelUiCode v-else class="ui-copy-box__text" lang="en" plain>{{ text }}</KestrelUiCode>
    <KestrelUiTooltip v-if="copyLabel">
      <KestrelUiButton
        variant="icon"
        size="sm"
        icon="copy"
        :aria-label="copyLabel"
        @click="copy(props.copyText ?? props.text)"
      />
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

  &--value {
    max-block-size: 16rem;
    margin: 0;
    overflow-y: auto;
    color: var(--k-text);
    white-space: pre-wrap;
  }
}
</style>
