<script setup lang="ts">
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import RenderFailureList from './RenderFailureList.vue'
import type { RenderFailureView } from '../utils/render-failure'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  detail: string
  when?: string
  cause?: string
  note?: string
  fix?: string
  reference?: string
  failure?: RenderFailureView
  unreadNote?: string
}>()
const emit = defineEmits<{ jump: [id: string]; place: [pointer: string] }>()

const { t } = useT()
const { copy } = useClipboardCopy('editorStatus.live.referenceCopied', 'editorStatus.live.referenceCopyFailed')
</script>

<template>
  <div class="editor-status-detail">
    <strong class="editor-status-detail__text">{{ detail }}</strong>
    <span v-if="when" class="editor-status-detail__when">{{ when }}</span>
    <RenderFailureList
      v-if="failure"
      :failure="failure"
      leads-to-fields
      @jump="emit('jump', $event)"
      @place="emit('place', $event)"
    >
      <p v-if="note" class="editor-status-detail__visitors">{{ note }}</p>
    </RenderFailureList>
    <KestrelUiFailureLines
      v-if="cause || fix || (note && !failure)"
      :cause="cause"
      :fix="fix"
      class="editor-status-detail__note"
    >
      <span v-if="note && !failure" class="editor-status-detail__visitors">{{ note }}</span>
    </KestrelUiFailureLines>
    <div v-if="reference" class="editor-status-detail__reference">
      <span class="editor-status-detail__label">{{ t('editorStatus.live.referenceLabel') }}</span>
      <span class="editor-status-detail__id">
        <KestrelUiCode plain>{{ reference }}</KestrelUiCode>
        <KestrelUiButton
          variant="icon"
          size="sm"
          icon="copy"
          :aria-label="t('editorStatus.live.referenceCopy')"
          @click="copy(reference)"
        />
      </span>
    </div>
    <p v-if="unreadNote" class="editor-status-detail__unread">{{ unreadNote }}</p>
    <slot />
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
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__visitors {
      display: block;
      margin: 0;
    }

    &__unread {
      margin: 0;
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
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
