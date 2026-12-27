<script setup lang="ts">
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import type { EventDeliveryStatus } from '#kestrel-admin/types/api'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useSystemAttention } from '#kestrel-admin/composables/useSystemAttention'
import { useT } from '#kestrel-admin/composables/useT'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'

const { t } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()

const PLACE = '\u0000'
const hint = computed(() => {
  const [before = '', after = ''] = t('events.seeInsightsAt', { place: PLACE }).split(PLACE)
  return [before, after] as const
})

const status = ref<EventDeliveryStatus | null>(null)
const notFound = ref(false)
const loadError = ref<DisplayText | null>(null)

const attention = useSystemAttention()
let inFlight = false

async function load(background = false) {
  if (inFlight) return
  inFlight = true
  const sent = attention.begin('events')
  try {
    status.value = await api<EventDeliveryStatus>(capabilities.route('eventsDeliveryStatus'), { background })
    sent.answer(status.value)
    notFound.value = false
    loadError.value = null
  } catch (e) {
    sent.failed(e)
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
const panel = ref<{ focusTitle: () => void } | null>(null)
const { reloading, recovered, reload } = useLoadRetry(
  () => load(),
  () => loadError.value !== null,
  panel,
)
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

const canSeeInsights = computed(() => capabilities.has('insightsManifest'))
</script>

<template>
  <section class="events-inline">
    <KestrelUiLiveStatus :message="recovered" />
    <KestrelUiPanel ref="panel" :title="t('system.tabs.events')">
      <template v-if="status" #help>{{ t('events.inlineNote') }}</template>
      <template v-if="status" #status>
        <KestrelUiBadge :variant="status.dead > 0 ? 'danger' : 'success'">{{
          status.dead > 0 ? t('events.pillFailed', { n: status.dead }) : t('events.pillNone')
        }}</KestrelUiBadge>
      </template>
      <template v-if="status" #actions>
        <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" @click="load">{{
          t('events.refresh')
        }}</KestrelUiButton>
      </template>
      <KestrelUiAlert v-if="notFound" variant="info">{{ t('events.deliveryNotAvailable') }}</KestrelUiAlert>
      <KestrelUiAlert v-else-if="loadError" variant="error">
        <KestrelUiMessageLines :text="loadError" />
        <template v-if="!status" #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="reloading"
            @click="reload"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>

      <template v-else-if="status">
        <KestrelUiFactList class="events-inline__facts">
          <dt>{{ t('events.failedInline') }}</dt>
          <dd>{{ status.dead }}</dd>
          <dt>{{ t('events.since') }}</dt>
          <dd><KestrelUiRelativeTime :at="status.since" /></dd>
          <dt>{{ t('events.lastFailure') }}</dt>
          <dd><KestrelUiRelativeTime :at="status.lastDeadAt" /></dd>
        </KestrelUiFactList>

        <p class="events-inline__loss">{{ t('events.inlineLoss') }}</p>
        <p class="events-inline__hint">
          {{ hint[0]
          }}<NuxtLink v-if="canSeeInsights" to="/admin/insights?tab=live">{{ t('events.insightsLive') }}</NuxtLink
          ><template v-else>{{ t('events.insightsLive') }}</template
          >{{ hint[1] }}
        </p>
      </template>
    </KestrelUiPanel>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .events-inline {
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden auto;

    &__loss,
    &__hint {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }
  }
}
</style>
