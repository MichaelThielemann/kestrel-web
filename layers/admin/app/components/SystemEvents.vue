<script setup lang="ts">
import type { DeadEvent, EventsQueueStatus } from '#kestrel-admin/types/api'
import { humanizeRelativeTime } from '#kestrel-admin/utils/humanize'
import { eventsRetryAll, eventsRetryOne } from '#kestrel-admin/actions/system'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useDeadLetterCount } from '#kestrel-admin/composables/useDeadLetterCount'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '../utils/validation-text'

const { t, lang } = useT()
const deps = useActionDeps()
const canRetryAll = computed(() => deps.capabilities.has('eventsRetryDead'))
const canRetryOne = computed(() => deps.capabilities.has('eventsRetryOne'))
const canDead = computed(() => deps.capabilities.has('eventsDead'))

const { refresh: refreshRailCount } = useDeadLetterCount({ poll: false })

const status = ref<EventsQueueStatus | null>(null)
const dead = ref<DeadEvent[]>([])
const notFound = ref(false)
const loadError = ref<string | null>(null)
const retryAllBusy = ref(false)
const retryOneBusy = ref<string | null>(null)
const confirmRetryAll = ref(false)

let inFlight = false

async function load(background = false) {
  if (inFlight) return
  inFlight = true
  try {
    const [s, d] = await Promise.all([
      deps.api<EventsQueueStatus>(deps.capabilities.route('eventsQueueStatus'), { background }),
      canDead.value ? deps.api<{ items: DeadEvent[] }>(deps.capabilities.route('eventsDead'), { query: { limit: 100 }, background }) : Promise.resolve({ items: [] }),
    ])
    status.value = s
    dead.value = d.items
    notFound.value = false
    loadError.value = null
  } catch (e) {
    if (apiErrorCode(e) === 'NOT_FOUND') {
      notFound.value = true
      loadError.value = null
    } else {
      notFound.value = false
      loadError.value = apiErrorText(t, e, t('events.dashLoadError'))
    }
  } finally {
    inFlight = false
  }
}
await load()

const POLL_MS = 5000
let pollId: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  pollId = setInterval(() => { void load(true) }, POLL_MS)
})
onUnmounted(() => {
  if (pollId === null) return
  clearInterval(pollId)
  pollId = null
})

async function reload() {
  await Promise.all([load(), refreshRailCount()])
}

async function retryAll() {
  const r = await runAction(eventsRetryAll, {
    deps,
    ops: { setBusy: (on) => { retryAllBusy.value = on }, busy: () => retryAllBusy.value },
    refresh: reload,
    count: dead.value.length,
  })
  if (r.ok) confirmRetryAll.value = false
}

function retryOne(event: DeadEvent) {
  return runAction(eventsRetryOne, {
    deps,
    ops: { setBusy: (on) => { retryOneBusy.value = on ? event.id : null }, busy: () => retryOneBusy.value === event.id },
    refresh: reload,
    id: event.id,
  })
}

const { formatDateTime } = useAdminFormat()
function absolute(ms: number | null): string { return ms === null ? '—' : formatDateTime(ms) }
function relative(ms: number | null): string { return ms === null ? '—' : humanizeRelativeTime(ms, lang.value) }
</script>

<template>
  <section class="events">
    <KestrelUiAlert v-if="notFound" variant="info">{{ t('events.notAvailable') }}</KestrelUiAlert>
    <KestrelUiAlert v-else-if="loadError" variant="error">{{ loadError }}</KestrelUiAlert>

    <template v-else-if="status">
      <KestrelUiAlert variant="info">{{ t('events.atLeastOnce') }}</KestrelUiAlert>

      <div class="events__status">
        <div class="events__stat">
          <span class="events__stat-label">{{ t('events.pending') }}</span>
          <span class="events__stat-value">{{ status.pending }}</span>
        </div>
        <div class="events__stat">
          <span class="events__stat-label">{{ t('events.running') }}</span>
          <span class="events__stat-value">{{ status.running }}</span>
        </div>
        <div class="events__stat">
          <span class="events__stat-label">{{ t('events.dead') }}</span>
          <span class="events__stat-value">{{ status.dead }}</span>
        </div>
        <div class="events__stat">
          <span class="events__stat-label">{{ t('events.done24h') }}</span>
          <span class="events__stat-value">{{ status.done24h }}</span>
        </div>
        <div class="events__stat">
          <span class="events__stat-label">{{ t('events.oldestPending') }}</span>
          <span class="events__stat-value" :title="absolute(status.oldestPendingAt)">{{ relative(status.oldestPendingAt) }}</span>
        </div>
        <div class="events__stat">
          <span class="events__stat-label">{{ t('events.worker') }}</span>
          <span class="events__stat-value">
            {{ status.worker.running ? t('events.workerRunning') : t('events.workerStopped') }}
            <span v-if="status.worker.lastTickAt !== null" :title="absolute(status.worker.lastTickAt)">
              ({{ t('events.lastTick', { at: relative(status.worker.lastTickAt) }) }})
            </span>
          </span>
        </div>
      </div>

      <div class="events__bar">
        <KestrelUiButton v-if="canRetryAll" type="button" variant="secondary" size="sm" icon="rotate-cw" :disabled="dead.length === 0" :loading="retryAllBusy" @click="confirmRetryAll = true">
          {{ t('events.retryAll') }}
        </KestrelUiButton>
        <KestrelUiButton type="button" variant="ghost" size="sm" icon="rotate-cw" @click="load">
          {{ t('events.refresh') }}
        </KestrelUiButton>
      </div>

      <KestrelUiTableScroll v-if="canDead" class="u-scroll" :label="t('system.tabs.events')">
        <KestrelUiTable stack>
          <template #head>
            <th scope="col">{{ t('events.colEvent') }}</th>
            <th scope="col">{{ t('events.colPipeline') }}</th>
            <th scope="col">{{ t('events.colRun') }}</th>
            <th scope="col">{{ t('events.colAttempts') }}</th>
            <th scope="col">{{ t('events.colError') }}</th>
            <th scope="col">{{ t('events.colFailedAt') }}</th>
            <th scope="col">{{ t('events.colCreatedAt') }}</th>
            <th class="ui-table__col--actions"><span class="ui-table__vh">{{ t('a11y.rowActions') }}</span></th>
          </template>
          <template #body>
            <tr v-for="event in dead" :key="event.id">
              <td class="events__mono">{{ event.name }}</td>
              <td class="events__mono">{{ event.pipeline || '—' }}</td>
              <td class="events__mono">{{ event.runId || '—' }}</td>
              <td>{{ event.attempts }}</td>
              <td class="events__error" :title="event.error">{{ event.error }}</td>
              <td :title="absolute(event.availableAt)">{{ relative(event.availableAt) }}</td>
              <td :title="absolute(event.createdAt)">{{ relative(event.createdAt) }}</td>
              <td class="ui-table__col--actions">
                <div class="ui-table__actions">
                  <KestrelUiButton
                    v-if="canRetryOne"
                    variant="ghost"
                    size="sm"
                    icon="rotate-cw"
                    :loading="retryOneBusy === event.id"
                    :disabled="retryOneBusy !== null"
                    :aria-label="t('events.retryOne')"
                    @click="retryOne(event)"
                  />
                </div>
              </td>
            </tr>
            <tr v-if="dead.length === 0">
              <td colspan="8" class="events__empty">{{ t('events.noDead') }}</td>
            </tr>
          </template>
        </KestrelUiTable>
      </KestrelUiTableScroll>
    </template>

    <KestrelUiDialog :open="confirmRetryAll" :title="t('events.retryAll')" @update:open="(v) => { if (!v) confirmRetryAll = false }">
      <p>{{ t(pluralRule(lang, dead.length) === 'one' ? 'events.confirmRetryAll_one' : 'events.confirmRetryAll_other', { count: dead.length }) }}</p>
      <template #footer>
        <KestrelUiButton variant="ghost" :disabled="retryAllBusy" @click="confirmRetryAll = false">{{ t('common.cancel') }}</KestrelUiButton>
        <KestrelUiButton variant="danger" :loading="retryAllBusy" @click="retryAll">{{ t('events.retryAll') }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .events {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;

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
    }

    &__bar {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
    }

    &__mono.events__mono {
      font-family: var(--k-font-mono);
    }

    &__error {
      max-width: 24rem;
      overflow-wrap: anywhere;
    }

    &__empty {
      color: var(--k-text-secondary);
      text-align: center;
      padding: var(--k-space-10);
    }
  }
}
</style>
