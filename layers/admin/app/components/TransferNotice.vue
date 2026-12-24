<script setup lang="ts">
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { useLayoutHeld } from '#kestrel-admin/composables/useLayoutHold'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { useTransferTracker } from '#kestrel-admin/composables/useTransferTracker'
import type { TransferRunning, TransferRunningJob } from '#kestrel-admin/types/api'

type RunningPhase = TransferRunningJob['phase']

const POLL_MS = 10_000
const FIRST_RETRY_MS = 5000
const MAX_RETRY_MS = 300_000
const MAX_OWN_RETRY_MS = 30_000
const LOST_AFTER_FAILURES = 3
const LINES: Record<RunningPhase, string> = {
  uploading: 'transfer.notice.uploading',
  uploaded: 'transfer.notice.uploaded',
  staging: 'transfer.notice.staging',
  staged: 'transfer.notice.staged',
  checking: 'transfer.notice.checking',
  checked: 'transfer.notice.checked',
  importing: 'transfer.notice.importing',
  relinking: 'transfer.notice.relinking',
  exporting: 'transfer.notice.exporting',
  packing: 'transfer.notice.packing',
}
const isRunningPhase = (phase: string | null): phase is RunningPhase => phase !== null && Object.hasOwn(LINES, phase)

const { t } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()
const route = useRoute()
const tracker = useTransferTracker()
const answered = ref<{ phases: RunningPhase[], total: number } | null>(null)
let timer: ReturnType<typeof setTimeout> | null = null
let disposed = false
let latest = 0
let retryMs = FIRST_RETRY_MS
let nextMs: number | null = null
const failures = ref(0)
const refused = ref(false)
const held = useLayoutHeld()

const onTransferTab = computed(() => route.path === '/admin/system' && route.query.tab === 'transfer')
const phases = computed<RunningPhase[]>(() => {
  if (refused.value || failures.value >= LOST_AFTER_FAILURES) return []
  if (answered.value !== null) return answered.value.phases
  const own = tracker.phase.value
  return isRunningPhase(own) ? [own] : []
})
const total = computed(() => (failures.value < LOST_AFTER_FAILURES ? answered.value?.total : undefined) ?? phases.value.length)
const sentence = computed(() => {
  const [first] = phases.value
  return total.value > 1 || first === undefined ? t('transfer.notice.count', { n: total.value }) : t(LINES[first])
})
const shownKey = computed(() => `${phases.value.join(',')}|${total.value}`)
const dismissed = ref<string | null>(null)
const wanted = computed(() => phases.value.length > 0 && !onTransferTab.value && dismissed.value !== shownKey.value)
const shownSentence = computed<string>((previous) => (wanted.value ? sentence.value : previous ?? ''))
const inLayout = ref(false)
watch([wanted, held], () => { if (!held.value) inLayout.value = wanted.value }, { immediate: true })

function dismiss() {
  dismissed.value = shownKey.value
  inLayout.value = false
}

const NONE: TransferRunning = { items: [], total: 0 }

function stopTimer() {
  if (timer !== null) clearTimeout(timer)
  timer = null
}

function schedule() {
  stopTimer()
  if (disposed || nextMs === null || document.hidden) return
  timer = setTimeout(() => { void refresh() }, nextMs)
}

function retryDelay(): number {
  if ((answered.value?.total ?? 0) > 0 && failures.value < LOST_AFTER_FAILURES) return POLL_MS
  const delay = Math.min(retryMs, isRunningPhase(tracker.phase.value) ? MAX_OWN_RETRY_MS : MAX_RETRY_MS)
  retryMs = Math.min(retryMs * 2, MAX_RETRY_MS)
  return delay
}

async function refresh() {
  stopTimer()
  nextMs = null
  const mine = ++latest
  try {
    const [imports, exports] = await Promise.all([
      capabilities.has('readRunningTransferJobs') ? api<TransferRunning>(capabilities.route('readRunningTransferJobs'), { background: true }) : NONE,
      capabilities.has('readRunningTransferExports') ? api<TransferRunning>(capabilities.route('readRunningTransferExports'), { background: true }) : NONE,
    ])
    if (mine !== latest) return
    const items = [...imports.items, ...exports.items].sort((a, b) => a.createdAt - b.createdAt)
    answered.value = { phases: items.map((item) => item.phase), total: imports.total + exports.total }
    retryMs = FIRST_RETRY_MS
    failures.value = 0
    refused.value = false
    if (answered.value.total > 0) nextMs = POLL_MS
  } catch (e) {
    if (mine !== latest) return
    if ([401, 403].includes(apiErrorStatus(e))) {
      answered.value = null
      failures.value = 0
      refused.value = true
      return
    }
    failures.value += 1
    nextMs = retryDelay()
  }
  schedule()
}

function onVisibility() {
  if (document.hidden) stopTimer()
  else if (nextMs !== null) void refresh()
}

const stopRoute = watch(() => route.path, () => { void refresh() })
const stopTracker = watch(tracker.id, () => { void refresh() })

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibility, { passive: true })
  void refresh()
})
onUnmounted(() => {
  disposed = true
  stopRoute()
  stopTracker()
  document.removeEventListener('visibilitychange', onVisibility)
  stopTimer()
})
</script>

<template>
  <div v-if="inLayout" class="transfer-notice" :class="{ 'transfer-notice--blank': !wanted }" :inert="!wanted">
    <KestrelUiIcon name="info" class="transfer-notice__icon" />
    <span class="transfer-notice__text">
      <span class="transfer-notice__line">{{ shownSentence }}</span>
      <NuxtLink to="/admin/system?tab=transfer" class="transfer-notice__link" :aria-label="t('transfer.notice.openLabel')">
        <span class="transfer-notice__open">{{ t('transfer.notice.open') }}</span>
        <KestrelUiIcon name="chevron-right" class="transfer-notice__go" />
      </NuxtLink>
    </span>
    <KestrelUiButton class="transfer-notice__close" size="sm" variant="ghost" icon="x" :aria-label="t('transfer.notice.dismiss')" @click="dismiss" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;
@use '../assets/scss/mixins';

#{$root} {
  .admin__main > .transfer-notice {
    order: 1;
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: var(--k-space-8);
    min-height: 38px;
    margin: var(--k-space-6) calc(-1 * var(--k-space-6)) calc(-1 * var(--k-space-6));
    padding: var(--k-space-4) var(--k-space-8);
    border-block-start: var(--k-line) solid var(--k-border);
    background: var(--k-bg-surface);
  }

  .admin__main > .transfer-notice--blank {
    opacity: 0;
  }

  .admin__main--flush > .transfer-notice {
    margin: 0;
  }

  .transfer-notice__icon {
    flex: 0 0 auto;
    color: var(--k-accent);
  }

  .transfer-notice__text {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    column-gap: var(--k-space-8);
  }

  .transfer-notice__link {
    color: var(--k-accent);
    font-weight: var(--k-weight-semibold);
  }

  .transfer-notice__go {
    display: none;
  }

  @media (max-width: 40rem) and (max-height: 40rem) {
    .transfer-notice__text {
      flex-wrap: nowrap;
      align-items: center;
    }

    .transfer-notice__line {
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .transfer-notice__open {
      @include mixins.sr-only;
    }

    .transfer-notice__go {
      display: block;
    }

    .transfer-notice__link {
      flex: 0 0 auto;
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: var(--k-space-24);
      min-height: var(--k-space-24);
    }
  }
}
</style>
