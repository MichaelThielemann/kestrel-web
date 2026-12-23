<script setup lang="ts">
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { useTransferTracker } from '#kestrel-admin/composables/useTransferTracker'
import type { TransferRunning, TransferRunningJob } from '#kestrel-admin/types/api'

type RunningPhase = TransferRunningJob['phase']

const POLL_MS = 10_000
const FIRST_RETRY_MS = 5000
const MAX_RETRY_MS = 300_000
const MAX_OWN_RETRY_MS = 30_000
const LOST_AFTER_FAILURES = 3
const SHOWN = 3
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

const onTransferTab = computed(() => route.path === '/admin/system' && route.query.tab === 'transfer')
const phases = computed<RunningPhase[]>(() => {
  if (failures.value >= LOST_AFTER_FAILURES) return []
  if (answered.value !== null) return answered.value.phases
  const own = tracker.phase.value
  return isRunningPhase(own) ? [own] : []
})
const more = computed(() => Math.max((answered.value?.total ?? phases.value.length) - SHOWN, 0))
const shownKey = computed(() => `${phases.value.join(',')}|${more.value}`)
const dismissed = ref<string | null>(null)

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
    if (answered.value.total > 0) nextMs = POLL_MS
  } catch (e) {
    if (mine !== latest) return
    if ([401, 403].includes(apiErrorStatus(e))) {
      answered.value = null
      failures.value = 0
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
  <div v-if="phases.length && !onTransferTab && dismissed !== shownKey" class="transfer-notice">
    <KestrelUiAlert variant="info" live="off">
      <span v-for="(phase, index) in phases.slice(0, SHOWN)" :key="index" class="transfer-notice__line">{{ t(LINES[phase]) }}</span>
      <span v-if="more" class="transfer-notice__line">{{ t('transfer.notice.more', { n: more }) }}</span>
      <NuxtLink to="/admin/system?tab=transfer" class="transfer-notice__link">{{ t('transfer.notice.open') }}</NuxtLink>
    </KestrelUiAlert>
    <KestrelUiButton class="transfer-notice__close" size="sm" variant="ghost" icon="x" :aria-label="t('transfer.notice.dismiss')" @click="dismissed = shownKey" />
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .admin__main > .transfer-notice {
    position: relative;
    order: 1;
    flex: 0 0 auto;
    align-self: flex-start;
    width: min(28rem, 100%);
    margin-block-start: var(--k-space-8);
    border-radius: var(--k-radius-md);
    background: var(--k-bg-surface);
  }

  .admin__main--flush > .transfer-notice {
    margin: var(--k-space-8);
    width: min(28rem, calc(100% - 2 * var(--k-space-8)));
  }

  .transfer-notice > .ui-alert {
    padding-inline-end: calc(2 * var(--k-space-24));
  }

  .transfer-notice__close {
    position: absolute;
    inset-block-start: var(--k-space-4);
    inset-inline-end: var(--k-space-4);
  }

  .transfer-notice__line {
    display: block;
  }

  .transfer-notice__link {
    color: var(--k-accent);
    font-weight: var(--k-weight-semibold);
  }
}
</style>
