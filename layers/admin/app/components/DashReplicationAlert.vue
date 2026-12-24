<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { ReplicationStatusWithNote } from '#kestrel-admin/types/api'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { noticeIcon } from '../utils/notice-icon'
import { replicationNoteGroups, replicationNoteLabel, replicationNotes, replicationNotesTitleKey, replicationNotesTone, type ReplicationNoteView } from '../utils/replication-notes'
import { replicationNoteBody } from '../utils/replication-note-body'
import { pluralRule } from '../utils/validation-text'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

const { t, lang } = useT()
const { formatDateTimeZone } = useAdminFormat()
const bodyOf = (note: ReplicationNoteView) => replicationNoteBody(t, note, formatDateTimeZone)
const labelOf = (note: ReplicationNoteView) => replicationNoteLabel(t, note, formatDateTimeZone)
const api = useAdminApi()
const capabilities = useCapabilities()

const notes = ref<ReplicationNoteView[]>([])
const loadError = ref<DisplayText | null>(null)
const detailId = useId()
const summaryId = (i: number) => `${detailId}-${i}`
const tone = computed(() => replicationNotesTone(notes.value))
const ordered = computed(() => replicationNoteGroups(notes.value).flatMap((g) => g.notes))
const describedBy = computed(() => ordered.value.map((_, i) => summaryId(i)).join(' '))
const title = computed(() => {
  const n = notes.value.filter((note) => note.tone === tone.value).length
  return t(replicationNotesTitleKey(tone.value, pluralRule(lang.value, n)), { n })
})

try {
  notes.value = replicationNotes(await api<ReplicationStatusWithNote>(capabilities.route('replicationStatus')))
} catch (e) {
  if (apiErrorCode(e) !== 'NOT_FOUND') loadError.value = apiErrorDisplay(t, e, t('replication.dashLoadError'))
}
</script>

<template>
  <p v-if="loadError" class="dash__alert dash__alert--error" role="alert">
    <KestrelUiIcon :name="noticeIcon.error" :size="16" />
    <KestrelUiMessageLines :text="loadError" />
  </p>
  <div v-else-if="notes.length" class="dash__alert dash-replication" :class="{ 'dash__alert--error': tone === 'error' }">
    <KestrelUiIcon :name="noticeIcon[tone]" :size="16" />
    <div class="dash-replication__text">
      <NuxtLink to="/admin/system?tab=replication" class="dash-replication__link" :aria-describedby="describedBy">{{ title }}</NuxtLink>
      <KestrelReplicationNote
        v-for="(n, i) in ordered"
        :key="i"
        :note="n.text"
        :body="bodyOf(n)"
        compact
        :summary-id="summaryId(i)"
        :label="notes.length > 1 ? labelOf(n) : undefined"
      />
    </div>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .dash-replication {
    &__text {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
      min-width: 0;
    }

    &__link {
      align-self: flex-start;
      color: var(--k-accent);
      font-weight: var(--k-weight-semibold);
      text-decoration: none;

      &:hover {
        text-decoration: underline;
        text-underline-offset: var(--k-space-2);
      }
    }
  }
}
</style>
