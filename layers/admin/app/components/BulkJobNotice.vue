<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BulkJob } from '#kestrel-admin/types/api'
import {
  bulkJobText,
  hasOutcomeToShow,
  isUnderWay,
  jobProgress,
  retryLabel,
  severalText,
  troubleText,
} from '../utils/bulk-jobs'
import { actionLabel } from '../utils/bulk-outcome'
import { undoLabel } from '../utils/bulk-undo'
import { useBulkJobFollow } from '#kestrel-admin/composables/useBulkJobFollow'
import { useBulkJobLink } from '#kestrel-admin/composables/useBulkJobLink'
import { useIdleSessionEnded } from '#kestrel-admin/composables/useIdleSession'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const jobs = useBulkJobFollow()
const { announcement, trouble } = jobs
const sessionEnded = useIdleSessionEnded()

const wanted = computed(() => jobs.shown.value.length > 0)
const listed = computed<readonly BulkJob[]>((before) => (wanted.value ? jobs.shown.value : (before ?? [])))
const only = computed(() => (listed.value.length === 1 ? listed.value[0] : undefined))
const running = computed(() => listed.value.filter(isUnderWay))
const away = computed(() => (running.value.length > 0 ? trouble.value : null))
const line = computed(() => {
  if (away.value !== null) return { tone: 'warning' as const, text: troubleText(t, away.value, running.value.length) }
  if (only.value === undefined) return severalText(t, listed.value)
  const said = bulkJobText(t, only.value, jobs.verb(only.value), jobs.notRun(only.value))
  const rest = jobs.trashLeft(only.value.id)
  if (rest === undefined) return said
  const more = t(rest === 'left' ? 'bulkJob.leftInTrash' : 'bulkJob.trashUnchecked')
  return { tone: 'warning' as const, text: { ...said.text, message: `${said.text.message} ${more}` } }
})
const progress = computed(() =>
  running.value.length > 0 && away.value === null ? jobProgress(t, running.value) : null,
)
const progressLabel = computed(() =>
  only.value === undefined ? t('bulkJob.title.list') : actionLabel(t, jobs.verb(only.value)),
)
const rerun = computed(() => (only.value !== undefined && only.value.open > 0 ? retryLabel(t, only.value) : undefined))

const dialog = ref(false)
const opened = ref<string | null>(null)
function open(id: string | null): void {
  opened.value = id
  dialog.value = true
}
useBulkJobLink(jobs, open)
const notice = ref<{ focus: () => void } | null>(null)
function focusLine(event: Event): void {
  event.preventDefault()
  notice.value?.focus()
}
function dismiss(): void {
  for (const job of listed.value) void jobs.close(job)
}
</script>

<template>
  <KestrelUiLiveStatus :message="announcement" />
  <KestrelAdminNoticeLine ref="notice" class="bulk-notice" :wanted="wanted" :tone="line.tone" @dismiss="dismiss">
    <div class="bulk-notice__line" :class="{ 'bulk-notice__line--steady': progress }">
      <KestrelUiMessageLines :text="line.text" />
    </div>
    <KestrelUiProgress
      v-if="progress"
      size="sm"
      class="bulk-notice__progress"
      :label="progressLabel"
      :value="progress.value"
      :value-text="progress.valueText"
    />
    <template #actions>
      <KestrelUiButton
        v-if="away === 'signedOut' && !sessionEnded"
        to="/admin/login"
        target="_blank"
        rel="noopener"
        size="sm"
        icon="external-link"
        >{{ t('session.signInNewTab') }}</KestrelUiButton
      >
      <KestrelUiButton v-if="only === undefined" size="sm" @click="open(null)">{{
        t('bulkJob.showAll')
      }}</KestrelUiButton>
      <template v-else-if="away === null">
        <KestrelUiButton v-if="hasOutcomeToShow(only) || jobs.corrected(only)" size="sm" @click="open(only.id)">{{
          t('bulkJob.showResult')
        }}</KestrelUiButton>
        <KestrelUiButton
          v-else-if="only.failed > jobs.notRun(only)"
          size="sm"
          icon="triangle-alert"
          @click="open(only.id)"
          >{{ t('bulkJob.failedCount', { n: only.failed - jobs.notRun(only) }) }}</KestrelUiButton
        >
        <KestrelUiButton
          v-if="rerun"
          size="sm"
          :loading="jobs.requested(only.id) === 'retry'"
          @click="jobs.retry(only)"
          >{{ rerun }}</KestrelUiButton
        >
        <KestrelUiButton
          v-if="jobs.undo.offered(only)"
          size="sm"
          icon="rotate-ccw"
          :loading="jobs.undo.starting(only.id)"
          @click="jobs.undo.run(only)"
          >{{ undoLabel(t, only) }}</KestrelUiButton
        >
        <KestrelUiButton
          v-if="isUnderWay(only)"
          size="sm"
          :loading="only.state === 'cancelling' || jobs.requested(only.id) === 'cancel'"
          @click="jobs.cancel(only)"
          >{{ t('common.cancel') }}</KestrelUiButton
        >
      </template>
    </template>
  </KestrelAdminNoticeLine>
  <KestrelBulkJobsDialog v-model:open="dialog" v-model:job="opened" :jobs="jobs" @opener-gone="focusLine" />
</template>

<style lang="scss" scoped>
.bulk-notice__progress {
  max-inline-size: 24rem;
  margin-block-start: var(--k-space-4);
}

@media (max-width: 40rem) and (max-height: 40rem) {
  .bulk-notice__line--steady {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .bulk-notice__progress {
    display: none;
  }
}
</style>
