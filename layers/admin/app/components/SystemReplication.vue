<script setup lang="ts">
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import type { ReplicationStatusWithNote, ReplicationPoint, ReplicationRestoreResult } from '#kestrel-admin/types/api'
import { replicationRestore, replicationSnapshot } from '#kestrel-admin/actions/system'
import type { RestoreTarget } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import { humanizeRelativeTime } from '#kestrel-admin/utils/humanize'
import { replicationNoteGroups, replicationNoteLabel, replicationNotes, replicationNotesTitleKey, type ReplicationNoteView } from '../utils/replication-notes'
import { replicationNoteBody } from '../utils/replication-note-body'
import { pluralRule } from '../utils/validation-text'
import { CODE_SLOTS, messageParts, restoreCommand, restoreInstant } from '../utils/replication-restore'

const { t, lang } = useT()
const deps = useActionDeps()
const canSnapshot = computed(() => deps.capabilities.has('replicationSnapshot'))
const canRestore = computed(() => deps.capabilities.has('replicationRestore'))
const canPoints = computed(() => deps.capabilities.has('replicationPoints'))

const status = ref<ReplicationStatusWithNote | null>(null)
const points = ref<ReplicationPoint[]>([])
const notFound = ref(false)
const loadError = ref<string | null>(null)
const pointsError = ref<string | null>(null)
const notes = computed(() => replicationNotes(status.value))
const errorNotes = computed(() => replicationNoteGroups(notes.value).find((g) => g.tone === 'error')?.notes ?? [])
const warningNotes = computed(() => replicationNoteGroups(notes.value).find((g) => g.tone === 'warning')?.notes ?? [])
const notesTitle = (tone: 'error' | 'warning', n: number) => t(replicationNotesTitleKey(tone, pluralRule(lang.value, n)), { n })
const snapshotBusy = ref(false)
const restoreBusy = ref<string | null>(null)
const restoreResult = ref<ReplicationRestoreResult | null>(null)
const restoreAt = ref<string | null>(null)
const confirmPoint = ref<ReplicationPoint | null>(null)
const confirmTime = ref<number | null>(null)
const resultAlert = ref<{ $el: Element } | null>(null)

async function loadPoints(): Promise<ReplicationPoint[]> {
  pointsError.value = null
  if (!canPoints.value) return []
  try {
    return await deps.api<ReplicationPoint[]>(deps.capabilities.route('replicationPoints'))
  } catch (e) {
    if (apiErrorCode(e) !== 'NOT_FOUND') pointsError.value = apiErrorText(t, e, t('replication.pointsLoadError'))
    return []
  }
}

async function load() {
  loadError.value = null
  notFound.value = false
  try {
    const [s, p] = await Promise.all([deps.api<ReplicationStatusWithNote>(deps.capabilities.route('replicationStatus')), loadPoints()])
    status.value = s
    points.value = p
  } catch (e) {
    if (apiErrorCode(e) === 'NOT_FOUND') notFound.value = true
    else loadError.value = apiErrorText(t, e, t('replication.loadError'))
  }
}
await load()

async function snapshotNow() {
  const result = await runAction(replicationSnapshot, {
    deps,
    ops: { setBusy: (on) => { snapshotBusy.value = on }, busy: () => snapshotBusy.value },
    onNotFound: () => { notFound.value = true },
    refresh: load,
  })
  toastUnexpected(deps, result)
}

let revealTimer: ReturnType<typeof setTimeout> | undefined
function revealResult() {
  const el = resultAlert.value?.$el
  if (el instanceof HTMLElement) el.focus()
}
onUnmounted(() => { if (revealTimer) clearTimeout(revealTimer) })

async function restore(point: RestoreTarget | null, busyKey: string) {
  const r = await runAction(replicationRestore, {
    deps,
    point,
    confirmed: true,
    ops: { setBusy: (on) => { restoreBusy.value = on ? busyKey : null }, busy: () => restoreBusy.value === busyKey },
    refresh: load,
  })
  toastUnexpected(deps, r)
  if (r.ok && r.result) {
    restoreResult.value = r.result
    confirmPoint.value = null
    confirmTime.value = null
    await nextTick()
    if (revealTimer) clearTimeout(revealTimer)
    revealTimer = setTimeout(revealResult, 0)
  }
}

function pointBusyKey(p: ReplicationPoint): string {
  return `point:${p.generation}:${p.at}`
}

function restoreToPoint(p: ReplicationPoint) {
  return restore({ generation: p.generation, at: p.at }, pointBusyKey(p))
}

function askRestoreToTime() {
  const ms = restoreAt.value ? new Date(restoreAt.value).getTime() : Number.NaN
  if (!Number.isNaN(ms)) confirmTime.value = ms
}

function restoreToTime(ms: number) {
  return restore({ at: ms }, 'time')
}

const confirmAt = computed(() => confirmPoint.value?.at ?? confirmTime.value)
const confirmOpen = computed(() => confirmPoint.value !== null || confirmTime.value !== null)
const confirmBusy = computed(() => (confirmPoint.value ? restoreBusy.value === pointBusyKey(confirmPoint.value) : restoreBusy.value === 'time'))

function closeConfirm() {
  confirmPoint.value = null
  confirmTime.value = null
}

function confirmRestore() {
  if (confirmPoint.value) return restoreToPoint(confirmPoint.value)
  if (confirmTime.value !== null) return restoreToTime(confirmTime.value)
}

const restoreParts = computed(() => {
  const result = restoreResult.value
  if (!result) return []
  const slots = { generation: CODE_SLOTS.first, file: CODE_SLOTS.second, command: CODE_SLOTS.third }
  const text = result.at === null ? t('replication.restoreDoneUndated', slots) : t('replication.restoreDone', { ...slots, at: absoluteWithZone(result.at) })
  const command = restoreCommand(result.at === null ? t('replication.restoreCommandTime') : restoreInstant(result.at))
  return messageParts(text, { [CODE_SLOTS.first]: result.generation, [CODE_SLOTS.second]: result.file, [CODE_SLOTS.third]: command })
})
const pendingFile = computed(() => {
  const file = status.value?.pendingRestore
  return file && restoreResult.value?.file !== file ? file : null
})
const warningCount = computed(() => warningNotes.value.length + (pendingFile.value === null ? 0 : 1))
const hintCommand = computed(() => restoreCommand(t('replication.restoreCommandTime')))
const pendingParts = computed(() => {
  const file = pendingFile.value
  if (file === null) return []
  const text = t('replication.pendingRestore', { file: CODE_SLOTS.first, command: CODE_SLOTS.second })
  return messageParts(text, { [CODE_SLOTS.first]: file, [CODE_SLOTS.second]: hintCommand.value })
})
const confirmParts = computed(() => {
  const at = confirmAt.value
  if (at === null) return []
  const text = t('replication.confirmRestoreHint', { at: absoluteWithZone(at), command: CODE_SLOTS.first })
  return messageParts(text, { [CODE_SLOTS.first]: restoreCommand(restoreInstant(at)) })
})

const { formatDateTime, formatDateTimeZone, formatSize } = useAdminFormat()
const bodyOf = (note: ReplicationNoteView) => replicationNoteBody(t, note, formatDateTimeZone)
const isLong = (note: ReplicationNoteView) => bodyOf(note).procedure !== undefined
const liveOf = (group: readonly ReplicationNoteView[]) => group.some(isLong) ? 'off' : 'auto'
const announcement = computed(() => [errorNotes.value, warningNotes.value]
  .flatMap((group, i) => group.some(isLong) ? [notesTitle(i === 0 ? 'error' : 'warning', group.length)] : [])
  .join(' '))
const labelOf = (note: ReplicationNoteView) => replicationNoteLabel(t, note, formatDateTimeZone)
function relative(ms: number | null): string { return ms === null ? '—' : humanizeRelativeTime(ms, lang.value) }
function absolute(ms: number | null): string | undefined { return ms === null ? undefined : formatDateTime(ms) }

const pill = computed<{ variant: 'success' | 'warning' | 'danger', text: string }>(() => {
  if (errorNotes.value.length) return { variant: 'danger', text: t('replication.pillError') }
  if (notes.value.length) return { variant: 'warning', text: t('replication.pillNote') }
  if (status.value?.pendingRestore) return { variant: 'warning', text: t('replication.pillRestoreStaged') }
  return { variant: 'success', text: t('replication.pillOk') }
})
function absoluteWithZone(ms: number | null): string { return ms === null ? '—' : formatDateTimeZone(ms) }

useUnsavedInput(() => restoreAt.value !== null)
</script>

<template>
  <section class="replication">
    <KestrelUiPanel v-if="notFound || loadError" :title="t('replication.statusTitle')">
      <KestrelUiAlert v-if="notFound" variant="info">{{ t('replication.notAvailable') }}</KestrelUiAlert>
      <KestrelUiAlert v-else variant="error"><KestrelUiMessageLines :text="loadError ?? ''" /></KestrelUiAlert>
    </KestrelUiPanel>

    <template v-else-if="status">
      <KestrelUiPanel :title="t('replication.statusTitle')" flush>
        <template #status>
          <KestrelUiBadge :variant="pill.variant">{{ pill.text }}</KestrelUiBadge>
        </template>
        <template v-if="canSnapshot" #actions>
          <KestrelUiButton type="button" variant="primary" size="sm" icon="upload" :loading="snapshotBusy" @click="snapshotNow">
            {{ t('replication.snapshotNow') }}
          </KestrelUiButton>
        </template>
        <p class="replication__announce" role="status">{{ announcement }}</p>
        <div v-if="restoreResult || status.pendingRestore || notes.length" class="replication__notes">
          <KestrelUiAlert v-if="restoreResult" ref="resultAlert" class="replication__result" variant="success" tabindex="-1">
            <template #title>{{ t('replication.restoreDoneTitle') }}</template>
            <template v-for="(part, n) in restoreParts" :key="n">
              <KestrelReplicationCommand v-if="part.text === CODE_SLOTS.third && part.code !== undefined" :command="part.code" />
              <KestrelReplicationCode v-else-if="part.code !== undefined" :value="part.code" />
              <template v-else>{{ part.text }}</template>
            </template>
          </KestrelUiAlert>

          <KestrelUiAlert v-if="errorNotes.length" class="replication__note" variant="error" :live="liveOf(errorNotes)">
            <template #title>{{ notesTitle('error', errorNotes.length) }}</template>
            <KestrelReplicationNote v-for="(n, i) in errorNotes" :key="i" :note="n.text" :body="bodyOf(n)" :label="notes.length > 1 ? labelOf(n) : undefined" />
          </KestrelUiAlert>
          <KestrelUiAlert v-if="warningCount" class="replication__note" variant="warning" :live="liveOf(warningNotes)">
            <template #title>{{ notesTitle('warning', warningCount) }}</template>
            <p v-if="pendingFile !== null">
              <template v-for="(part, n) in pendingParts" :key="n">
                <KestrelReplicationCommand v-if="part.text === CODE_SLOTS.second && part.code !== undefined" :command="part.code" />
                <KestrelReplicationCode v-else-if="part.code !== undefined" :value="part.code" />
                <template v-else>{{ part.text }}</template>
              </template>
            </p>
            <KestrelReplicationNote v-for="(n, i) in warningNotes" :key="i" :note="n.text" :body="bodyOf(n)" :label="notes.length > 1 ? labelOf(n) : undefined" />
          </KestrelUiAlert>
        </div>

        <KestrelUiStatStrip :label="t('replication.statusTitle')">
          <KestrelUiStat :label="t('replication.generation')" :value="status.generation ?? '—'" plain mono />
          <KestrelUiStat :label="t('replication.lastSync')" :value="relative(status.lastSyncAt)" :hint="absolute(status.lastSyncAt)" plain />
          <KestrelUiStat :label="t('replication.lastSnapshot')" :value="relative(status.lastSnapshotAt)" :hint="absolute(status.lastSnapshotAt)" plain />
          <KestrelUiStat :label="t('replication.lastCheckpoint')" :value="relative(status.lastCheckpointAt)" :hint="absolute(status.lastCheckpointAt)" plain />
          <KestrelUiStat :label="t('replication.walBytes')" :value="formatSize(status.walBytes)" />
        </KestrelUiStatStrip>
      </KestrelUiPanel>

      <KestrelUiPanel v-if="canRestore" :title="t('replication.restoreTitle')">
        <p class="replication__effect">{{ t('replication.restoreEffect') }}</p>
        <div class="replication__restore-time">
          <span id="replication-restore-at-label" class="replication__restore-time-label">{{ t('replication.restoreToTime') }}</span>
          <div class="replication__restore-row">
            <KestrelUiDatePicker v-model="restoreAt" precision="datetime" :locale="lang" labelledby="replication-restore-at-label" />
            <KestrelUiButton
              class="replication__restore"
              type="button"
              variant="secondary"
              size="sm"
              icon="rotate-ccw"
              :disabled="!restoreAt"
              :loading="restoreBusy === 'time'"
              @click="askRestoreToTime"
            >
              {{ t('replication.restore') }}
            </KestrelUiButton>
          </div>
        </div>
        <KestrelUiAlert class="replication__restore-hint" variant="info">
          <p>{{ t('replication.restoreHint') }}</p>
          <p>{{ t('replication.restoreHintCommand') }}</p>
          <KestrelReplicationCommand :command="hintCommand" />
          <p>{{ t('replication.restoreHintScope') }}</p>
        </KestrelUiAlert>
      </KestrelUiPanel>

      <KestrelUiPanel v-if="canPoints || pointsError" :title="t('replication.pointsTitle')" :flush="!pointsError">
        <KestrelUiAlert v-if="pointsError" variant="error"><KestrelUiMessageLines :text="pointsError" /></KestrelUiAlert>
        <KestrelUiEmptyState v-else-if="points.length === 0" :title="t('replication.noPoints')" />
        <KestrelUiTableScroll v-else class="replication__points" :label="t('replication.colWhen')">
          <KestrelUiTable>
            <template #head>
              <th scope="col">{{ t('replication.colWhen') }}</th>
              <th scope="col">{{ t('replication.colKind') }}</th>
              <th scope="col">{{ t('replication.colGeneration') }}</th>
              <th class="ui-table__col--actions"><span class="ui-table__vh">{{ t('a11y.rowActions') }}</span></th>
            </template>
            <template #body>
              <tr v-for="p in points" :key="`${p.kind}:${p.key}`">
                <td><KestrelUiRelativeTime :at="p.at" /></td>
                <td><span class="replication__badge" :class="`replication__badge--${p.kind}`">{{ t(`replication.kind.${p.kind}`) }}</span></td>
                <td><KestrelReplicationCode :value="p.generation" plain /></td>
                <td class="ui-table__col--actions">
                  <div class="ui-table__actions">
                    <KestrelUiButton
                      v-if="canRestore"
                      variant="ghost"
                      size="sm"
                      icon="rotate-ccw"
                      :disabled="restoreBusy !== null"
                      :aria-label="t('replication.restoreToPoint')"
                      @click="confirmPoint = p"
                    />
                  </div>
                </td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </KestrelUiPanel>
    </template>

    <KestrelUiDialog
      :open="confirmOpen"
      :title="confirmPoint ? t('replication.restoreToPoint') : t('replication.restoreToTime')"
      :locked="restoreBusy !== null"
      @update:open="(v) => { if (!v) closeConfirm() }"
    >
      <p v-if="confirmAt !== null">{{ t('replication.confirmRestore', { at: absoluteWithZone(confirmAt) }) }}</p>
      <p class="replication__confirm-hint">
        <template v-for="(part, n) in confirmParts" :key="n">
          <KestrelReplicationCommand v-if="part.code !== undefined" :command="part.code" />
          <template v-else>{{ part.text }}</template>
        </template>
      </p>
      <template #footer>
        <KestrelUiButton variant="ghost" :disabled="restoreBusy !== null" @click="closeConfirm">{{ t('common.cancel') }}</KestrelUiButton>
        <KestrelUiButton variant="danger-primary" :loading="confirmBusy" @click="confirmRestore">
          {{ t('replication.restore') }}
        </KestrelUiButton>
      </template>
    </KestrelUiDialog>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .replication {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden auto;

    &__announce {
      @include mixins.sr-only;
    }

    &__points {
      min-height: 12rem;
    }

    &__notes {
      overflow-wrap: anywhere;
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
      padding: var(--k-space-8) var(--k-space-12);
    }

    &__restore-time {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
    }
    &__restore-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-8);
    }
    &__restore-time-label {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }

    &__badge {
      display: inline-block;
      padding: 0 var(--k-space-4);
      border: 1px solid var(--k-border);
      border-radius: var(--k-radius-sm);
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      letter-spacing: 0.03em;

      &--snapshot {
        border-color: var(--k-accent);
        color: var(--k-accent);
      }
    }

    &__result {
      scroll-margin-block-start: var(--k-h-bar);
    }

    &__note {
      overflow-wrap: anywhere;

      .replication-note + .replication-note,
      p + .replication-note {
        margin-top: var(--k-space-8);
      }
    }

    &__restore-hint {
      max-width: 60ch;

      p + p {
        margin-top: var(--k-space-4);
      }
    }

    &__effect {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__confirm-hint {
      margin-top: var(--k-space-6);
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
  }
}
</style>
