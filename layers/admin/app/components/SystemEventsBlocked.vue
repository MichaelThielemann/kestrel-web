<script setup lang="ts">
import type { EventsQueueStatus } from '#kestrel-admin/types/api'
import { blockedRuns } from '../utils/blocked-runs'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

const props = defineProps<{ status: EventsQueueStatus }>()

const { t } = useT()
const { formatDateTime } = useAdminFormat()

const runs = computed(() => blockedRuns(props.status).map((run) => ({
  key: run.lane ?? '',
  scope: run.lane === null ? t('events.blockedMain') : t('events.blockedLane', { lane: run.lane }),
  event: run.event,
  pipeline: run.pipeline,
  since: t('events.blockedSince', { at: formatDateTime(run.startedAt) }),
})))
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
          <span class="events-blocked__text"><code class="events-blocked__name">{{ run.event }}</code><template v-if="run.pipeline !== ''">{{ ` ${t('events.blockedIn')} ` }}<code class="events-blocked__name">{{ run.pipeline }}</code></template>, {{ run.since }}</span>
        </li>
      </ul>
    </KestrelUiAlert>
  </KestrelUiPanel>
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

    &__text {
      overflow-wrap: anywhere;
    }

    &__name {
      font-family: var(--k-font-mono);
      font-size: 0.9em;
    }
  }
}
</style>
