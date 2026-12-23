<script setup lang="ts">
import { codeSegments } from '../utils/export-messages'
import type { ReplicationNoteBody } from '../utils/replication-note-body'
import { useClipboardCopy } from '#kestrel-admin/composables/useClipboardCopy'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ note: string; summaryId?: string; summary?: string; label?: string; body?: ReplicationNoteBody; compact?: boolean; fix?: string }>()

const { t } = useT()
const { copy } = useClipboardCopy('replication.noteCopied', 'replication.noteCopyFailed')
const plain = (text: string) => codeSegments(text).map((run) => run.text).join('')
</script>

<template>
  <div class="replication-note">
    <KestrelReplicationNoteBody v-if="body" :body="body" :summary-id="summaryId" :compact="compact" />
    <template v-else>
      <p :id="summaryId" class="replication-note__summary"><KestrelInlineCodeText :text="summary ?? t('replication.noteAction')" /></p>
      <KestrelUiFixLine v-if="fix" :fix="fix" />
    </template>
    <KestrelUiDisclosure v-if="!(compact && body?.brief)" :label="label ? `${t('replication.noteDetails')}: ${plain(label)}` : undefined" plain>
      <template #summary>{{ t('replication.noteDetails') }}</template>
      <div class="replication-note__raw">
        <KestrelUiCode plain class="replication-note__text">{{ note }}</KestrelUiCode>
        <KestrelUiTooltip>
          <KestrelUiButton variant="icon" size="sm" icon="copy" :aria-label="t('replication.noteCopy')" @click="copy(note)" />
          <template #content>{{ t('replication.noteCopy') }}</template>
        </KestrelUiTooltip>
      </div>
    </KestrelUiDisclosure>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .replication-note {
  display: flex;
  flex-direction: column;
  gap: var(--k-space-6);
  min-width: 0;
  font-weight: var(--k-weight-regular);
  color: var(--k-text);

  &__summary {
    margin: 0;

    p {
      margin: 0;
    }
  }

  &__raw {
    display: flex;
    align-items: flex-start;
    gap: var(--k-space-6);
    margin-top: var(--k-space-6);
    padding: var(--k-space-6) var(--k-space-8);
    border: var(--k-line) solid var(--k-border);
    border-radius: var(--k-radius-sm);
    background: var(--k-bg-surface);
  }

  &__text {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--k-text-secondary);
    font-size: var(--k-text-sm);
    line-height: var(--k-leading-sm);
  }
}
</style>
