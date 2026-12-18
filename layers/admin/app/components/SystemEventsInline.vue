<script setup lang="ts">
import type { EventDeliveryStatus } from '#kestrel-admin/types/api'
import { humanizeRelativeTime } from '#kestrel-admin/utils/humanize'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

const { t, lang } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()

const PLACE = '\u0000'
const hint = computed(() => {
  const [before = '', after = ''] = t('events.seeInsightsAt', { place: PLACE }).split(PLACE)
  return [before, after] as const
})

const status = ref<EventDeliveryStatus | null>(null)
const notFound = ref(false)
const loadError = ref<string | null>(null)

let inFlight = false

async function load(background = false) {
  if (inFlight) return
  inFlight = true
  try {
    status.value = await api<EventDeliveryStatus>(capabilities.route('eventsDeliveryStatus'), { background })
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

const canSeeInsights = computed(() => capabilities.has('insightsManifest'))

const { formatDateTime } = useAdminFormat()
function absolute(ms: number | null): string { return ms === null ? '—' : formatDateTime(ms) }
function relative(ms: number | null): string { return ms === null ? '—' : humanizeRelativeTime(ms, lang.value) }
</script>

<template>
  <section class="events-inline">
    <KestrelUiAlert v-if="notFound" variant="info">{{ t('events.deliveryNotAvailable') }}</KestrelUiAlert>
    <KestrelUiAlert v-else-if="loadError" variant="error">{{ loadError }}</KestrelUiAlert>

    <template v-else-if="status">
      <KestrelUiAlert variant="info">{{ t('events.inlineNote') }}</KestrelUiAlert>

      <dl class="events-inline__facts">
        <dt>{{ t('events.failedInline') }}</dt>
        <dd>{{ status.dead }}</dd>
        <dt>{{ t('events.since') }}</dt>
        <dd :title="absolute(status.since)">{{ relative(status.since) }}</dd>
        <dt>{{ t('events.lastFailure') }}</dt>
        <dd :title="absolute(status.lastDeadAt)">{{ relative(status.lastDeadAt) }}</dd>
      </dl>

      <p class="events-inline__hint">
        {{ hint[0] }}<NuxtLink v-if="canSeeInsights" to="/admin/insights?tab=live">{{ t('events.insightsLive') }}</NuxtLink><template v-else>{{ t('events.insightsLive') }}</template>{{ hint[1] }}
      </p>

      <div class="events-inline__bar">
        <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" @click="load">
          {{ t('events.refresh') }}
        </KestrelUiButton>
      </div>
    </template>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .events-inline {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);

    &__facts {
      display: grid;
      grid-template-columns: fit-content(60%) minmax(0, 1fr);
      gap: var(--k-space-4) var(--k-space-8);
      margin: 0;

      dt {
        color: var(--k-text-secondary);
        font-size: var(--k-text-md);
        line-height: var(--k-leading-md);
      }
      dd {
        margin: 0;
        font-weight: var(--k-weight-medium);
      }
    }

    &__hint {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }

    &__bar {
      display: flex;
      align-items: center;
      gap: var(--k-space-6);
    }
  }
}
</style>
