<script setup lang="ts">
import { codeSegments } from '../utils/export-messages'
import type { ReplicationNoteBody } from '../utils/replication-note-body'
import { useT } from '#kestrel-admin/composables/useT'

withDefaults(
  defineProps<{
    note: string
    summaryId?: string
    summary?: string
    label?: string
    body?: ReplicationNoteBody
    compact?: boolean
    kind?: 'message' | 'details'
  }>(),
  { summaryId: undefined, summary: undefined, label: undefined, body: undefined, kind: 'message' },
)

const { t } = useT()
const plain = (text: string) =>
  codeSegments(text)
    .map((run) => run.text)
    .join('')
</script>

<template>
  <div class="replication-note">
    <KestrelReplicationNoteBody
      v-if="body"
      :body="body"
      :summary-id="summaryId"
      :compact="compact"
      :among="label !== undefined"
    />
    <p v-else :id="summaryId" class="replication-note__summary">
      <KestrelInlineCodeText :text="summary ?? t('replication.noteAction')" />
    </p>
    <template v-if="!(compact && body?.brief)">
      <KestrelUiDisclosure
        v-if="kind === 'details'"
        :label="label ? `${t('replication.noteDetails')}: ${plain(label)}` : undefined"
        plain
      >
        <template #summary>{{ t('replication.noteDetails') }}</template>
        <KestrelUiCopyBox :text="note" :copy-label="t('replication.detailsCopy')" />
      </KestrelUiDisclosure>
      <KestrelServerMessage v-else :text="note" :label="label" />
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} :is(p, .replication-note) + .replication-note {
  margin-block-start: var(--k-space-16);
}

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
}
</style>
