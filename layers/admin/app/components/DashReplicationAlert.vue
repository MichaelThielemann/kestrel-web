<script setup lang="ts">
import type { ReplicationStatusWithNote } from '#kestrel-admin/types/api'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { noticeIcon } from '../utils/notice-icon'
import { isExpectedFirstStart, replicationNoteKinds } from '../utils/replication-note'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()

const note = ref<string | null>(null)
const loadError = ref<string | null>(null)
const detailId = useId()
const firstStart = computed(() => note.value !== null && isExpectedFirstStart(replicationNoteKinds(note.value)))

try {
  const status = await api<ReplicationStatusWithNote>(capabilities.route('replicationStatus'))
  if (typeof status.note === 'string') note.value = status.note
} catch (e) {
  if (apiErrorCode(e) !== 'NOT_FOUND') loadError.value = apiErrorText(t, e, t('replication.dashLoadError'))
}
</script>

<template>
  <p v-if="loadError" class="dash__alert dash__alert--error" role="alert">
    <KestrelUiIcon :name="noticeIcon.error" :size="16" />
    <span>{{ loadError }}</span>
  </p>
  <div v-else-if="note !== null" class="dash__alert dash-replication" :class="{ 'dash__alert--info': firstStart }">
    <KestrelUiIcon :name="firstStart ? noticeIcon.info : noticeIcon.warning" :size="16" />
    <div class="dash-replication__text">
      <NuxtLink to="/admin/system?tab=replication" class="dash-replication__link" :aria-describedby="detailId">{{ t(firstStart ? 'dash.replicationNoteInfo' : 'dash.replicationNote') }}</NuxtLink>
      <KestrelReplicationNote :note="note" :summary-id="detailId" />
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
      color: inherit;
      font-weight: var(--k-weight-semibold);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }
}
</style>
