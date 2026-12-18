<script setup lang="ts">
import { isExpectedFirstStart, replicationNoteKinds } from '../utils/replication-note'
import type { ReplicationStatusWithNote, ReplicationPoint, ReplicationRestoreResult } from '#kestrel-admin/types/api'
import { humanizeRelativeTime } from '#kestrel-admin/utils/humanize'
import { replicationRestore, replicationSnapshot } from '#kestrel-admin/actions/system'
import type { RestoreTarget } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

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
const note = computed(() => (typeof status.value?.note === 'string' ? status.value.note : null))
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

const { formatDateTime, formatDateTimeZone, formatSize } = useAdminFormat()
function absolute(ms: number | null): string { return ms === null ? '—' : formatDateTime(ms) }
function absoluteWithZone(ms: number | null): string { return ms === null ? '—' : formatDateTimeZone(ms) }
function relative(ms: number | null): string { return ms === null ? '—' : humanizeRelativeTime(ms, lang.value) }
</script>

<template>
  <section class="replication">
    <KestrelUiAlert v-if="notFound" variant="info">{{ t('replication.notAvailable') }}</KestrelUiAlert>
    <KestrelUiAlert v-else-if="loadError" variant="error">{{ loadError }}</KestrelUiAlert>

    <template v-else-if="status">
      <KestrelUiAlert v-if="restoreResult" ref="resultAlert" variant="success" tabindex="-1">
        <template #title>{{ t('replication.restoreDoneTitle') }}</template>
        {{ t('replication.restoreDone', { generation: restoreResult.generation, at: absoluteWithZone(restoreResult.at), file: restoreResult.file }) }}
      </KestrelUiAlert>

      <KestrelUiAlert v-if="status.pendingRestore || note !== null" class="replication__note" :variant="!status.pendingRestore && note !== null && isExpectedFirstStart(replicationNoteKinds(note)) ? 'info' : 'warning'" :title="status.pendingRestore ?? undefined">
        <template v-if="note !== null" #title>{{ t('replication.noteTitle') }}</template>
        <p v-if="status.pendingRestore">{{ t('replication.pendingRestore') }}</p>
        <KestrelReplicationNote v-if="note !== null" :note="note" />
      </KestrelUiAlert>

      <div class="replication__status">
        <div class="replication__stat">
          <span class="replication__stat-label">{{ t('replication.generation') }}</span>
          <span class="replication__stat-value">{{ status.generation ?? '—' }}</span>
        </div>
        <div class="replication__stat">
          <span class="replication__stat-label">{{ t('replication.lastSync') }}</span>
          <span class="replication__stat-value" :title="absolute(status.lastSyncAt)">{{ relative(status.lastSyncAt) }}</span>
        </div>
        <div class="replication__stat">
          <span class="replication__stat-label">{{ t('replication.lastSnapshot') }}</span>
          <span class="replication__stat-value" :title="absolute(status.lastSnapshotAt)">{{ relative(status.lastSnapshotAt) }}</span>
        </div>
        <div class="replication__stat">
          <span class="replication__stat-label">{{ t('replication.lastCheckpoint') }}</span>
          <span class="replication__stat-value" :title="absolute(status.lastCheckpointAt)">{{ relative(status.lastCheckpointAt) }}</span>
        </div>
        <div class="replication__stat">
          <span class="replication__stat-label">{{ t('replication.walBytes') }}</span>
          <span class="replication__stat-value">{{ formatSize(status.walBytes) }}</span>
        </div>
      </div>

      <div class="replication__bar">
        <KestrelUiButton v-if="canSnapshot" type="button" variant="secondary" size="sm" icon="upload" :loading="snapshotBusy" @click="snapshotNow">
          {{ t('replication.snapshotNow') }}
        </KestrelUiButton>
        <div v-if="canRestore" class="replication__restore-time">
          <span id="replication-restore-at-label" class="replication__restore-time-label">{{ t('replication.restoreToTime') }}</span>
          <KestrelUiDatePicker v-model="restoreAt" precision="datetime" :locale="lang" labelledby="replication-restore-at-label" />
          <KestrelUiButton
            class="replication__restore"
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :disabled="!restoreAt"
            :loading="restoreBusy === 'time'"
            @click="askRestoreToTime"
          >
            {{ t('replication.restore') }}
          </KestrelUiButton>
        </div>
      </div>

      <KestrelUiAlert v-if="canRestore" class="replication__restore-hint" variant="info">
        <p>{{ t('replication.restoreHint') }}</p>
        <p>{{ t('replication.restoreHintCommand') }} <code class="replication__command">kestrel restore</code></p>
      </KestrelUiAlert>

      <KestrelUiAlert v-if="pointsError" variant="error">{{ pointsError }}</KestrelUiAlert>
      <KestrelUiTableScroll v-else-if="canPoints" class="u-scroll replication__points" :label="t('replication.colWhen')">
        <KestrelUiTable>
          <template #head>
            <th scope="col">{{ t('replication.colWhen') }}</th>
            <th scope="col">{{ t('replication.colKind') }}</th>
            <th scope="col">{{ t('replication.colGeneration') }}</th>
            <th class="ui-table__col--actions"><span class="ui-table__vh">{{ t('a11y.rowActions') }}</span></th>
          </template>
          <template #body>
            <tr v-for="p in points" :key="`${p.kind}:${p.key}`">
              <td :title="absolute(p.at)">{{ relative(p.at) }}</td>
              <td><span class="replication__badge" :class="`replication__badge--${p.kind}`">{{ t(`replication.kind.${p.kind}`) }}</span></td>
              <td>{{ p.generation }}</td>
              <td class="ui-table__col--actions">
                <div class="ui-table__actions">
                  <KestrelUiButton
                    v-if="canRestore"
                    variant="ghost"
                    size="sm"
                    icon="rotate-cw"
                    :disabled="restoreBusy !== null"
                    :aria-label="t('replication.restoreToPoint')"
                    @click="confirmPoint = p"
                  />
                </div>
              </td>
            </tr>
            <tr v-if="points.length === 0">
              <td colspan="4" class="replication__empty">{{ t('replication.noPoints') }}</td>
            </tr>
          </template>
        </KestrelUiTable>
      </KestrelUiTableScroll>
    </template>

    <KestrelUiDialog
      :open="confirmOpen"
      :title="confirmPoint ? t('replication.restoreToPoint') : t('replication.restoreToTime')"
      @update:open="(v) => { if (!v) closeConfirm() }"
    >
      <p v-if="confirmAt !== null">{{ t('replication.confirmRestore', { at: absoluteWithZone(confirmAt) }) }}</p>
      <p class="replication__confirm-hint">{{ t('replication.confirmRestoreHint', { at: absoluteWithZone(confirmAt) }) }}</p>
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
@use '../assets/scss/scope' as *;

#{$root} {
  .replication {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden auto;

    > div.replication__points {
      min-height: 12rem;
    }

    &__status {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-10);
      flex: 0 0 auto;
    }

    &__stat {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
      min-width: 8rem;
    }
    &__stat-label {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }
    &__stat-value {
      font-weight: var(--k-weight-medium);
      overflow-wrap: anywhere;
    }

    &__bar {
      flex: 0 0 auto;
      display: flex;
      align-items: flex-end;
      flex-wrap: wrap;
      gap: var(--k-space-10);
    }

    &__restore-time {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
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

    &__note {
      flex: 0 0 auto;
      overflow-wrap: anywhere;

      p + p {
        margin-top: var(--k-space-4);
      }
    }

    &__restore-hint {
      flex: 0 0 auto;
      max-width: 60ch;

      p + p {
        margin-top: var(--k-space-4);
      }
    }

    &__command {
      font-family: var(--k-font-mono);
      white-space: nowrap;
    }

    &__empty {
      color: var(--k-text-secondary);
      text-align: center;
      padding: var(--k-space-10);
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
