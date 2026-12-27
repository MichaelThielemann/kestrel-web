<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import type { ReplicationStatusWithNote, ReplicationPoint, ReplicationRestoreResult } from '#kestrel-admin/types/api'
import { replicationRestore, replicationSnapshot } from '#kestrel-admin/actions/system'
import type { NewerGeneration, RestoreTarget } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'
import { useSystemAttention } from '#kestrel-admin/composables/useSystemAttention'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'
import { humanizeRelativeTime } from '#kestrel-admin/utils/humanize'
import {
  replicationNoteGroups,
  replicationNoteLabel,
  replicationNotes,
  replicationNotesTitleKey,
  type ReplicationNoteView,
} from '../utils/replication-notes'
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
const loadError = ref<DisplayText | null>(null)
const pointsError = ref<DisplayText | null>(null)
const notes = computed(() => replicationNotes(status.value))
const errorNotes = computed(() => replicationNoteGroups(notes.value).find((g) => g.tone === 'error')?.notes ?? [])
const warningNotes = computed(() => replicationNoteGroups(notes.value).find((g) => g.tone === 'warning')?.notes ?? [])
const notesTitle = (tone: 'error' | 'warning', n: number) =>
  t(replicationNotesTitleKey(tone, pluralRule(lang.value, n)), { n })
const snapshotBusy = ref(false)
const snapshotChecking = ref(false)
const restoreBusy = ref<string | null>(null)
const restoreResult = ref<ReplicationRestoreResult | null>(null)
const restoreAt = ref<string | null>(null)
const restoreAtHeld = ref(false)
const confirmPoint = ref<ReplicationPoint | null>(null)
const confirmTime = ref<number | null>(null)
const resultAlert = ref<{ $el: Element } | null>(null)

async function loadPoints(): Promise<ReplicationPoint[]> {
  if (!canPoints.value) return []
  try {
    const listed = await deps.api<ReplicationPoint[]>(deps.capabilities.route('replicationPoints'))
    pointsError.value = null
    return listed
  } catch (e) {
    pointsError.value = apiErrorCode(e) === 'NOT_FOUND' ? null : apiErrorDisplay(t, e, t('replication.pointsLoadError'))
    return []
  }
}

const attention = useSystemAttention()
async function load() {
  const sent = attention.begin('replication')
  try {
    const [s, p] = await Promise.all([
      deps.api<ReplicationStatusWithNote>(deps.capabilities.route('replicationStatus')),
      loadPoints(),
    ])
    status.value = s
    sent.answer(s)
    points.value = p
    loadError.value = null
    notFound.value = false
  } catch (e) {
    sent.failed(e)
    if (apiErrorCode(e) === 'NOT_FOUND') notFound.value = true
    else loadError.value = apiErrorDisplay(t, e, t('replication.loadError'))
  }
}
const statusPanel = ref<{ focusTitle: () => void } | null>(null)
const pointsPanel = ref<{ focusTitle: () => void } | null>(null)
const statusRetry = useLoadRetry(load, () => loadError.value !== null || notFound.value, statusPanel)
const pointsRetry = useLoadRetry(
  async () => {
    points.value = await loadPoints()
  },
  () => pointsError.value !== null,
  pointsPanel,
)
const recovered = computed(() => statusRetry.recovered.value || pointsRetry.recovered.value)
await load()

const confirmSnapshot = ref(false)
const newer = ref<NewerGeneration | null>(null)
const refusals = ref(0)
const snapshotButton = ref<{ focus: () => void } | null>(null)

async function askSnapshot() {
  if (snapshotChecking.value) return
  snapshotChecking.value = true
  await load()
  snapshotChecking.value = false
  if (loadError.value !== null || notFound.value) {
    await nextTick()
    if (document.activeElement === document.body) statusPanel.value?.focusTitle()
    return
  }
  refusals.value = 0
  const seen = status.value?.newerGeneration
  if (status.value?.generation === null) await snapshotNow()
  else if (seen?.replicaChecked && seen.generation !== null) askAbout(seen)
  else await snapshotNow(null)
}

function askAbout(found: NewerGeneration) {
  newer.value = found
  confirmSnapshot.value = true
}

async function askAnew(found: NewerGeneration) {
  confirmSnapshot.value = false
  await nextTick()
  snapshotButton.value?.focus()
  refusals.value += 1
  askAbout(found)
}

async function snapshotNow(expected?: string | null) {
  const refused: NewerGeneration[] = []
  const result = await runAction(replicationSnapshot, {
    deps,
    expected,
    onNewer: (found) => {
      refused.push(found)
    },
    ops: {
      setBusy: (on) => {
        snapshotBusy.value = on
      },
      busy: () => snapshotBusy.value,
    },
    onNotFound: () => {
      notFound.value = true
    },
    refresh: load,
  })
  toastUnexpected(deps, result)
  const [found] = refused
  if (found) await askAnew(found)
  else confirmSnapshot.value = false
}

let revealTimer: ReturnType<typeof setTimeout> | undefined
function revealResult() {
  const el = resultAlert.value?.$el
  if (el instanceof HTMLElement) el.focus()
}
onUnmounted(() => {
  if (revealTimer) clearTimeout(revealTimer)
})

async function restore(point: RestoreTarget | null, busyKey: string) {
  const r = await runAction(replicationRestore, {
    deps,
    point,
    confirmed: true,
    ops: {
      setBusy: (on) => {
        restoreBusy.value = on ? busyKey : null
      },
      busy: () => restoreBusy.value === busyKey,
    },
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
const confirmBusy = computed(() =>
  confirmPoint.value ? restoreBusy.value === pointBusyKey(confirmPoint.value) : restoreBusy.value === 'time',
)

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
  const text =
    result.at === null
      ? t('replication.restoreDoneUndated', slots)
      : t('replication.restoreDone', { ...slots, at: absoluteWithZone(result.at) })
  const command = restoreCommand(result.at === null ? t('replication.restoreCommandTime') : restoreInstant(result.at))
  return messageParts(text, {
    [CODE_SLOTS.first]: result.generation,
    [CODE_SLOTS.second]: result.file,
    [CODE_SLOTS.third]: command,
  })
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
const liveOf = (group: readonly ReplicationNoteView[]) => (group.some(isLong) ? 'off' : 'auto')
const announcement = computed(() =>
  [errorNotes.value, warningNotes.value]
    .flatMap((group, i) => (group.some(isLong) ? [notesTitle(i === 0 ? 'error' : 'warning', group.length)] : []))
    .join(' '),
)
const labelOf = (note: ReplicationNoteView) => replicationNoteLabel(t, note, formatDateTimeZone)
function relative(ms: number | null): string {
  return ms === null ? '—' : humanizeRelativeTime(ms, lang.value)
}
function absolute(ms: number | null): string | undefined {
  return ms === null ? undefined : formatDateTime(ms)
}

const pill = computed<{ variant: 'success' | 'warning' | 'danger'; text: string }>(() => {
  if (errorNotes.value.length) return { variant: 'danger', text: t('replication.pillError') }
  if (notes.value.length) return { variant: 'warning', text: t('replication.pillNote') }
  if (status.value?.pendingRestore) return { variant: 'warning', text: t('replication.pillRestoreStaged') }
  return { variant: 'success', text: t('replication.pillOk') }
})
function absoluteWithZone(ms: number | null): string {
  return ms === null ? '—' : formatDateTimeZone(ms)
}

useUnsavedInput(() => restoreAt.value !== null || restoreAtHeld.value)
</script>

<template>
  <section class="replication">
    <KestrelUiLiveStatus :message="recovered" />
    <KestrelUiPanel v-if="notFound || loadError" ref="statusPanel" :title="t('replication.statusTitle')">
      <KestrelUiAlert v-if="notFound" variant="info">{{ t('replication.notAvailable') }}</KestrelUiAlert>
      <KestrelUiAlert v-else variant="error">
        <KestrelUiMessageLines :text="loadError ?? ''" />
        <template #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="statusRetry.reloading.value"
            @click="statusRetry.reload"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>
    </KestrelUiPanel>

    <template v-else-if="status">
      <KestrelUiPanel ref="statusPanel" :title="t('replication.statusTitle')" flush>
        <template #status>
          <KestrelUiBadge :variant="pill.variant">{{ pill.text }}</KestrelUiBadge>
        </template>
        <template v-if="canSnapshot" #actions>
          <KestrelUiButton
            ref="snapshotButton"
            type="button"
            variant="primary"
            size="sm"
            icon="upload"
            :loading="snapshotChecking || snapshotBusy"
            @click="askSnapshot"
          >
            {{ t('replication.snapshotNow') }}
          </KestrelUiButton>
        </template>
        <p class="replication__announce" role="status">{{ announcement }}</p>
        <div v-if="restoreResult || status.pendingRestore || notes.length" class="replication__notes">
          <KestrelUiAlert
            v-if="restoreResult"
            ref="resultAlert"
            class="replication__result"
            variant="success"
            tabindex="-1"
          >
            <template #title>{{ t('replication.restoreDoneTitle') }}</template>
            <template v-for="(part, n) in restoreParts" :key="n">
              <KestrelReplicationCommand
                v-if="part.text === CODE_SLOTS.third && part.code !== undefined"
                :command="part.code"
              />
              <KestrelReplicationCode v-else-if="part.code !== undefined" :value="part.code" />
              <template v-else>{{ part.text }}</template>
            </template>
          </KestrelUiAlert>

          <KestrelUiAlert v-if="errorNotes.length" class="replication__note" variant="error" :live="liveOf(errorNotes)">
            <template #title>{{ notesTitle('error', errorNotes.length) }}</template>
            <KestrelReplicationNote
              v-for="(n, i) in errorNotes"
              :key="i"
              :note="n.text"
              :body="bodyOf(n)"
              :label="notes.length > 1 ? labelOf(n) : undefined"
            />
          </KestrelUiAlert>
          <KestrelUiAlert v-if="warningCount" class="replication__note" variant="warning" :live="liveOf(warningNotes)">
            <template #title>{{ notesTitle('warning', warningCount) }}</template>
            <p v-if="pendingFile !== null">
              <template v-for="(part, n) in pendingParts" :key="n">
                <KestrelReplicationCommand
                  v-if="part.text === CODE_SLOTS.second && part.code !== undefined"
                  :command="part.code"
                />
                <KestrelReplicationCode v-else-if="part.code !== undefined" :value="part.code" />
                <template v-else>{{ part.text }}</template>
              </template>
            </p>
            <KestrelReplicationNote
              v-for="(n, i) in warningNotes"
              :key="i"
              :note="n.text"
              :body="bodyOf(n)"
              :label="notes.length > 1 ? labelOf(n) : undefined"
            />
          </KestrelUiAlert>
        </div>

        <KestrelUiStatStrip :label="t('replication.statusTitle')">
          <KestrelUiStat
            :label="t('replication.generation')"
            :value="status.generation ?? '—'"
            plain
            :mono="status.generation !== null"
          />
          <KestrelUiStat
            :label="t('replication.lastSync')"
            :value="relative(status.lastSyncAt)"
            :hint="absolute(status.lastSyncAt)"
            plain
          />
          <KestrelUiStat
            :label="t('replication.lastSnapshot')"
            :value="relative(status.lastSnapshotAt)"
            :hint="absolute(status.lastSnapshotAt)"
            plain
          />
          <KestrelUiStat
            :label="t('replication.lastCheckpoint')"
            :value="relative(status.lastCheckpointAt)"
            :hint="absolute(status.lastCheckpointAt)"
            plain
          />
          <KestrelUiStat :label="t('replication.walBytes')" :value="formatSize(status.walBytes)" />
        </KestrelUiStatStrip>
      </KestrelUiPanel>

      <KestrelUiPanel v-if="canRestore" :title="t('replication.restoreTitle')">
        <template #help>
          <p>{{ t('replication.restoreHint') }}</p>
          <p>{{ t('replication.restoreHintScope') }}</p>
        </template>
        <p class="replication__effect">{{ t('replication.restoreEffect') }}</p>
        <p class="replication__effect">{{ t('replication.restoreScope') }}</p>
        <div class="replication__restore-time">
          <span id="replication-restore-at-label" class="replication__restore-time-label">{{
            t('replication.restoreToTimeShort')
          }}</span>
          <KestrelUiControlRow class="replication__restore-row">
            <KestrelUiDatePicker
              v-model="restoreAt"
              precision="datetime"
              :locale="lang"
              labelledby="replication-restore-at-label"
              @incomplete="restoreAtHeld = $event"
            />
            <KestrelUiButton
              class="replication__restore"
              type="button"
              variant="secondary"
              size="sm"
              icon="rotate-ccw"
              :disabled="!restoreAt || restoreAtHeld"
              :loading="restoreBusy === 'time'"
              @click="askRestoreToTime"
            >
              {{ t('replication.restore') }}
            </KestrelUiButton>
          </KestrelUiControlRow>
        </div>
        <KestrelUiAlert class="replication__restore-hint" variant="info">
          <p>{{ t('replication.restoreHintCommand') }}</p>
          <KestrelReplicationCommand :command="hintCommand" />
        </KestrelUiAlert>
      </KestrelUiPanel>

      <KestrelUiPanel
        v-if="canPoints || pointsError"
        ref="pointsPanel"
        :title="t('replication.pointsTitle')"
        :flush="!pointsError"
      >
        <KestrelUiAlert v-if="pointsError" variant="error">
          <KestrelUiMessageLines :text="pointsError" />
          <template #actions
            ><KestrelUiButton
              type="button"
              variant="secondary"
              size="sm"
              icon="rotate-cw"
              :loading="pointsRetry.reloading.value"
              @click="pointsRetry.reload"
              >{{ t('common.retry') }}</KestrelUiButton
            ></template
          >
        </KestrelUiAlert>
        <KestrelUiEmptyState v-else-if="points.length === 0" icon="history" :title="t('replication.noPoints')" />
        <KestrelUiTableScroll v-else class="replication__points" :label="t('replication.colWhen')">
          <KestrelUiTable stack>
            <template #head>
              <th scope="col">{{ t('replication.colWhen') }}</th>
              <th scope="col">{{ t('replication.colKind') }}</th>
              <th scope="col">{{ t('replication.colGeneration') }}</th>
              <th class="ui-table__col--actions">
                <span class="ui-table__vh">{{ t('a11y.rowActions') }}</span>
              </th>
            </template>
            <template #body>
              <tr v-for="p in points" :key="`${p.kind}:${p.key}`">
                <td>
                  <KestrelUiDotList
                    ><span>{{ absolute(p.at) }}</span
                    ><span class="replication__ago"><KestrelUiRelativeTime :at="p.at" /></span
                  ></KestrelUiDotList>
                </td>
                <td>
                  <KestrelUiBadge variant="outline" :tone="p.kind === 'snapshot' ? 'accent' : 'neutral'">{{
                    t(`replication.kind.${p.kind}`)
                  }}</KestrelUiBadge>
                </td>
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

    <KestrelReplicationSnapshotConfirm
      :open="confirmSnapshot"
      :newer="newer"
      :refusals="refusals"
      :busy="snapshotBusy"
      @cancel="confirmSnapshot = false"
      @confirm="snapshotNow(newer?.generation ?? null)"
    />
    <KestrelUiDialog
      :open="confirmOpen"
      :title="confirmPoint ? t('replication.restoreToPoint') : t('replication.restoreToTime')"
      :locked="restoreBusy !== null"
      @update:open="
        (v) => {
          if (!v) closeConfirm()
        }
      "
    >
      <p v-if="confirmAt !== null">{{ t('replication.confirmRestore', { at: absoluteWithZone(confirmAt) }) }}</p>
      <p class="replication__confirm-hint">
        <template v-for="(part, n) in confirmParts" :key="n">
          <KestrelReplicationCommand v-if="part.code !== undefined" :command="part.code" />
          <template v-else>{{ part.text }}</template>
        </template>
      </p>
      <template #footer>
        <KestrelUiDialogCancel :disabled="restoreBusy !== null" @cancel="closeConfirm" />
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

    &__notes {
      overflow-wrap: anywhere;
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
      padding: var(--k-space-8) var(--k-space-12);
      border-block-end: var(--k-line) solid var(--k-border);
    }

    &__ago {
      color: var(--k-text-muted);
      white-space: nowrap;
    }

    &__restore-time {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
    }
    &__restore-time-label {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
      font-weight: var(--k-weight-semibold);
      color: var(--k-text-secondary);
    }

    &__result {
      scroll-margin-block-start: var(--k-h-bar);
    }

    &__note {
      overflow-wrap: anywhere;
    }

    &__restore-hint {
      max-width: 60ch;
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
