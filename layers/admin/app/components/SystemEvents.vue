<script setup lang="ts">
import type { DeadEvent, EventsQueueStatus } from '#kestrel-admin/types/api'
import { eventsRetryAll, eventsRetryOne } from '#kestrel-admin/actions/system'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { toastUnexpected, unexpectedText } from '#kestrel-admin/actions/steps/notify'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useSystemAttention } from '#kestrel-admin/composables/useSystemAttention'
import { useT } from '#kestrel-admin/composables/useT'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { pluralRule } from '../utils/validation-text'
import { deadFailure } from '../utils/dead-reason'
import { humanizeRelativeTime } from '../utils/humanize'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'

const { t, lang } = useT()
const { formatDateTime } = useAdminFormat()

function relative(at: number | null): string {
  return at === null ? '—' : humanizeRelativeTime(at, lang.value)
}
function absolute(at: number | null): string | undefined {
  return at === null ? undefined : formatDateTime(at)
}
const deps = useActionDeps()
const canRetryAll = computed(() => deps.capabilities.has('eventsRetryDead'))
const canRetryOne = computed(() => deps.capabilities.has('eventsRetryOne'))
const canDead = computed(() => deps.capabilities.has('eventsDead'))

const attention = useSystemAttention()

const status = ref<EventsQueueStatus | null>(null)
const dead = ref<DeadEvent[]>([])
const notFound = ref(false)
const loadError = ref<DisplayText | null>(null)
const retryAllBusy = ref(false)
const retryOneBusy = ref<string | null>(null)
const confirmRetryAll = ref(false)
const retryAllError = ref<DisplayText | null>(null)
const retryAllTone = ref<'warning' | null>(null)
const retryNotice = ref<DisplayText | null>(null)

let inFlight = false

async function load(background = false) {
  if (inFlight) return
  inFlight = true
  try {
    const [s, d] = await Promise.all([
      deps.api<EventsQueueStatus>(deps.capabilities.route('eventsQueueStatus'), { background }),
      canDead.value
        ? deps.api<{ items: DeadEvent[] }>(deps.capabilities.route('eventsDead'), { query: { limit: 100 }, background })
        : Promise.resolve({ items: [] }),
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
      loadError.value = apiErrorDisplay(t, e, t('events.dashLoadError'))
    }
  } finally {
    inFlight = false
  }
}
await load()

const POLL_MS = 5000
let pollId: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  pollId = setInterval(() => {
    void load(true)
  }, POLL_MS)
})
onUnmounted(() => {
  if (pollId === null) return
  clearInterval(pollId)
  pollId = null
})

const panel = ref<{ focusTitle: () => void } | null>(null)
const { reloading, recovered, reload: reloadView } = useLoadRetry(load, () => loadError.value !== null, panel)

function refreshView() {
  retryNotice.value = null
  void load()
}

async function reload() {
  await Promise.all([load(), attention.refresh('events')])
}

function askRetryAll() {
  retryNotice.value = null
  retryAllError.value = null
  confirmRetryAll.value = true
}

async function retryAll() {
  const r = await runAction(eventsRetryAll, {
    deps,
    ops: {
      setBusy: (on) => {
        retryAllBusy.value = on
      },
      busy: () => retryAllBusy.value,
      setError: (message, tone) => {
        retryAllError.value = message
        retryAllTone.value = tone ?? null
      },
    },
    refresh: reload,
    count: dead.value.length,
    notice: (message) => {
      retryNotice.value = message
    },
  })
  const unexpected = unexpectedText(t, r, t('events.retryFailed'))
  if (unexpected !== null) {
    retryAllError.value = unexpected
    retryAllTone.value = null
  }
  if (r.ok) confirmRetryAll.value = false
}

async function retryOne(event: DeadEvent) {
  retryNotice.value = null
  const r = await runAction(eventsRetryOne, {
    deps,
    ops: {
      setBusy: (on) => {
        retryOneBusy.value = on ? event.id : null
      },
      busy: () => retryOneBusy.value === event.id,
    },
    refresh: reload,
    id: event.id,
    event: event.name,
    notice: (message) => {
      retryNotice.value = message
    },
  })
  toastUnexpected(deps, r, t('events.retryFailed'))
  return r
}
</script>

<template>
  <section class="events">
    <KestrelUiLiveStatus :message="recovered" />
    <KestrelUiPanel v-if="notFound || loadError" :title="t('system.tabs.events')">
      <KestrelUiAlert v-if="notFound" variant="info">{{ t('events.notAvailable') }}</KestrelUiAlert>
      <KestrelUiAlert v-else variant="error">
        <KestrelUiMessageLines :text="loadError ?? ''" />
        <template #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="reloading"
            data-test="events-retry"
            @click="reloadView"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>
    </KestrelUiPanel>

    <template v-else-if="status">
      <KestrelUiPanel ref="panel" :title="t('events.queueTitle')" flush>
        <template #help>{{ t('events.atLeastOnce') }}</template>
        <template #status>
          <KestrelUiBadge :variant="status.worker.running ? 'success' : 'warning'">{{
            status.worker.running ? t('events.pillRunning') : t('events.pillStopped')
          }}</KestrelUiBadge>
        </template>
        <template #actions>
          <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" @click="refreshView">{{
            t('events.refresh')
          }}</KestrelUiButton>
        </template>
        <KestrelUiStatStrip :label="t('events.queueTitle')">
          <KestrelUiStat :label="t('events.pending')" :value="status.pending" />
          <KestrelUiStat :label="t('events.running')" :value="status.running" />
          <KestrelUiStat :label="t('events.dead')" :value="status.dead" />
          <KestrelUiStat :label="t('events.done24h')" :value="status.done24h" />
          <KestrelUiStat
            :label="t('events.oldestPending')"
            :value="relative(status.oldestPendingAt)"
            :hint="absolute(status.oldestPendingAt)"
            plain
          />
          <KestrelUiStat
            :label="t('events.worker')"
            :value="status.worker.running ? t('events.workerRunning') : t('events.workerStopped')"
            :hint="
              status.worker.lastTickAt === null
                ? undefined
                : t('events.lastTick', { at: relative(status.worker.lastTickAt) })
            "
            plain
          />
        </KestrelUiStatStrip>
      </KestrelUiPanel>

      <KestrelSystemEventsBlocked :status="status" @changed="reload" />

      <KestrelUiPanel v-if="canDead || canRetryAll" :title="t('events.dead')" :flush="canDead">
        <template #status>
          <KestrelUiBadge :variant="status.dead > 0 ? 'danger' : 'success'">{{
            status.dead > 0 ? t('events.pillFailed', { n: status.dead }) : t('events.pillNone')
          }}</KestrelUiBadge>
        </template>
        <template v-if="canRetryAll" #actions>
          <KestrelUiButton
            type="button"
            variant="primary"
            size="sm"
            icon="rotate-cw"
            :disabled="dead.length === 0"
            :loading="retryAllBusy"
            @click="askRetryAll"
          >
            {{ t('events.retryAll') }}
          </KestrelUiButton>
        </template>
        <KestrelUiAlert v-if="retryNotice" variant="warning" band
          ><KestrelUiMessageLines :text="retryNotice"
        /></KestrelUiAlert>
        <KestrelUiEmptyState v-if="canDead && dead.length === 0" icon="check" :title="t('events.noDead')" />
        <KestrelUiTableScroll v-else-if="canDead" :label="t('system.tabs.events')">
          <KestrelUiTable stack>
            <template #head>
              <th scope="col">{{ t('events.colEvent') }}</th>
              <th scope="col">{{ t('events.colPipeline') }}</th>
              <th scope="col">{{ t('events.colRun') }}</th>
              <th scope="col" data-numeric>{{ t('events.colAttempts') }}</th>
              <th scope="col">{{ t('events.colError') }}</th>
              <th scope="col" class="ui-table__col--nowrap">{{ t('events.colFailedAt') }}</th>
              <th scope="col" class="ui-table__col--nowrap">{{ t('events.colCreatedAt') }}</th>
              <th class="ui-table__col--actions">
                <span class="ui-table__vh">{{ t('a11y.rowActions') }}</span>
              </th>
            </template>
            <template #body>
              <tr v-for="event in dead" :key="event.id">
                <td class="ui-table__cell--code"><KestrelUiBreakableText :text="event.name" /></td>
                <td class="ui-table__cell--code">
                  <KestrelUiBreakableText v-if="event.pipeline" :text="event.pipeline" /><KestrelUiEmptyText
                    v-else
                    as="span"
                  />
                </td>
                <td class="ui-table__cell--code ui-table__col--id">
                  <KestrelUiEmptyText as="span" :value="event.runId" />
                </td>
                <td data-numeric>{{ event.attempts }}</td>
                <td class="events__error ui-table__col--message">
                  <KestrelUiFailureLines v-bind="deadFailure(t, event)" />
                </td>
                <td><KestrelUiRelativeTime :at="event.availableAt" /></td>
                <td><KestrelUiRelativeTime :at="event.createdAt" /></td>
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
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </KestrelUiPanel>
    </template>

    <KestrelUiDialog
      :open="confirmRetryAll"
      :title="
        t(pluralRule(lang, dead.length) === 'one' ? 'events.retryAllTitle_one' : 'events.retryAllTitle_other', {
          count: dead.length,
        })
      "
      @update:open="
        (v) => {
          if (!v) confirmRetryAll = false
        }
      "
    >
      <div class="ui-dialog__stack">
        <KestrelUiAlert v-if="retryAllError" :variant="retryAllTone ?? 'error'"
          ><KestrelUiMessageLines :text="retryAllError"
        /></KestrelUiAlert>
      </div>
      <template #footer>
        <KestrelUiDialogCancel :disabled="retryAllBusy" @cancel="confirmRetryAll = false" />
        <KestrelUiButton variant="primary" :loading="retryAllBusy" @click="retryAll">{{
          t(pluralRule(lang, dead.length) === 'one' ? 'events.retryAllAction_one' : 'events.retryAllAction_other', {
            count: dead.length,
          })
        }}</KestrelUiButton>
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
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden auto;

    &__error {
      max-width: 24rem;
      white-space: pre-line;
    }
  }
}
</style>
