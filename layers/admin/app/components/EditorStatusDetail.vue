<script setup lang="ts">
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { noticeIcon } from '../utils/notice-icon'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ detail: string; when?: string; note?: string; reference?: string }>()

const { t } = useT()
const { copy } = useClipboardCopy('editorStatus.live.referenceCopied', 'editorStatus.live.referenceCopyFailed')
</script>

<template>
  <div class="editor-status-detail">
    <strong class="editor-status-detail__text">{{ detail }}</strong>
    <span v-if="when" class="editor-status-detail__when">{{ when }}</span>
    <span v-if="note" class="editor-status-detail__note"><KestrelUiIcon :name="noticeIcon.error" :size="14" />{{ note }}</span>
    <div v-if="reference" class="editor-status-detail__reference">
      <span class="editor-status-detail__label">{{ t('editorStatus.live.referenceLabel') }}</span>
      <span class="editor-status-detail__id">
        <KestrelUiCode plain>{{ reference }}</KestrelUiCode>
        <KestrelUiButton variant="icon" size="sm" icon="copy" :aria-label="t('editorStatus.live.referenceCopy')" @click="copy(reference)" />
      </span>
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .editor-status-detail {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);

    &__text {
      font-weight: var(--k-weight-semibold);
    }

    &__when,
    &__label {
      color: var(--k-text-secondary);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__note {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-6);
      color: var(--k-danger-text);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);

      .ui-icon {
        flex: none;
        margin-top: var(--k-space-2);
      }
    }

    &__reference {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-2);
    }

    &__id {
      display: flex;
      align-items: center;
      gap: var(--k-space-8);

      code {
        min-inline-size: 0;
        font-family: var(--k-font-mono);
        font-size: var(--k-text-sm);
        line-height: var(--k-leading-sm);
        overflow-wrap: anywhere;
        user-select: text;
      }
    }
  }
}
</style>
