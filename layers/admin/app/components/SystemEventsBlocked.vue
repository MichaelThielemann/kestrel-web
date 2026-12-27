<script setup lang="ts">
import type { EventsQueueStatus } from '#kestrel-admin/types/api'
import { blockedRuns, type AbandonTarget } from '../utils/blocked-runs'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ status: EventsQueueStatus }>()
const emit = defineEmits<{ changed: [] }>()

const { t } = useT()
const { formatDateTime } = useAdminFormat()
const deps = useActionDeps()

const canAbandon = computed(() => deps.capabilities.has('eventsAbandon'))
const target = ref<AbandonTarget | null>(null)
const settled = ref<Record<string, 'abandoned' | 'gone'>>({})
const notes = new Map<string, HTMLElement>()

const runs = computed(() =>
  blockedRuns(props.status).map((run) => ({
    key: run.lane ?? '',
    id: run.id,
    scope: run.lane === null ? t('events.blockedMain') : t('events.blockedLane', { lane: run.lane }),
    event: run.event,
    pipeline: run.pipeline,
    since: t('events.blockedSince', { at: formatDateTime(run.startedAt) }),
    settled: settled.value[run.id] ?? null,
  })),
)

function noteRef(id: string, el: unknown) {
  if (el instanceof HTMLElement) notes.set(id, el)
  else notes.delete(id)
}

function ask(run: { id: string; event: string; pipeline: string }) {
  target.value = { id: run.id, event: run.event, pipeline: run.pipeline }
}

const FOCUS_DELAY_MS = 150
let focusTimer: ReturnType<typeof setTimeout> | null = null

function onDone(outcome: { id: string; gone: boolean }) {
  settled.value = { ...settled.value, [outcome.id]: outcome.gone ? 'gone' : 'abandoned' }
  emit('changed')
  if (outcome.gone) return
  if (focusTimer !== null) clearTimeout(focusTimer)
  focusTimer = setTimeout(() => {
    focusTimer = null
    notes.get(outcome.id)?.focus()
  }, FOCUS_DELAY_MS)
}

onUnmounted(() => {
  if (focusTimer === null) return
  clearTimeout(focusTimer)
  focusTimer = null
})
</script>

<template>
  <KestrelUiPanel v-if="runs.length > 0" :title="t('events.blockedTitle')">
    <template #status>
      <KestrelUiBadge variant="warning">{{ t('events.pillBlocked', { n: runs.length }) }}</KestrelUiBadge>
    </template>
    <KestrelUiAlert variant="warning">
      <p class="events-blocked__intro">{{ t('events.blockedIntro') }}</p>
      <ul class="events-blocked__list">
        <li v-for="run in runs" :key="run.key" class="events-blocked__run">
          <span class="events-blocked__scope">{{ run.scope }}</span>
          <span class="events-blocked__text"
            ><KestrelUiCode class="events-blocked__name"><KestrelInsightsName :name="run.event" /></KestrelUiCode
            ><template v-if="run.pipeline !== ''"
              >{{ ` ${t('events.blockedIn')} `
              }}<KestrelUiCode class="events-blocked__name"
                ><KestrelInsightsName :name="run.pipeline" /></KestrelUiCode></template
            >, {{ run.since }}</span
          >
          <template v-if="canAbandon">
            <p v-if="run.settled" :ref="(el) => noteRef(run.id, el)" class="events-blocked__note" tabindex="-1">
              {{
                t(run.settled === 'gone' ? 'events.abandonGoneNote' : 'events.abandonedNote', {
                  list: t('events.dead'),
                })
              }}
            </p>
            <div v-else class="events-blocked__actions">
              <KestrelUiButton
                type="button"
                variant="danger"
                size="sm"
                icon="ban"
                :aria-label="t('events.abandonRunFor', { event: run.event })"
                @click="ask(run)"
                >{{ t('events.abandonRun') }}</KestrelUiButton
              >
            </div>
          </template>
        </li>
      </ul>
    </KestrelUiAlert>
  </KestrelUiPanel>
  <KestrelSystemEventsAbandonDialog :run="target" @update:run="target = null" @done="onDone" />
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .events-blocked {
    &__list {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
      margin: var(--k-space-6) 0 0;
      padding: 0;
      list-style: none;
    }

    &__run {
      display: flex;
      flex-direction: column;
    }

    &__scope {
      font-weight: var(--k-weight-semibold);
    }

    &__actions {
      margin-top: var(--k-space-4);
    }

    &__note {
      margin: var(--k-space-4) 0 0;
      font-weight: var(--k-weight-semibold);
    }
  }
}
</style>
