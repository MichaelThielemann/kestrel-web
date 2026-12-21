<script setup lang="ts">
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'
import { useAdminApi } from '#kestrel-admin/composables/useAdminApi'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'
import { useTransferTracker } from '#kestrel-admin/composables/useTransferTracker'
import type { TransferJob } from '#kestrel-admin/types/api'
import { isTransferRunning } from '#kestrel-admin/utils/transfer'

const POLL_MS = 10_000

const { t } = useT()
const api = useAdminApi()
const capabilities = useCapabilities()
const route = useRoute()
const { id, job, phase, track } = useTransferTracker()
let timer: ReturnType<typeof setTimeout> | null = null

const onTransferTab = computed(() => route.path === '/admin/system' && route.query.tab === 'transfer')
const importing = computed(() => phase.value === 'checking' || phase.value === 'importing' || phase.value === 'relinking')
const progress = computed(() => job.value?.progress ?? null)

async function refresh() {
  timer = null
  if (id.value === null || !capabilities.has('readTransferJob')) return
  if (!onTransferTab.value) {
    try {
      job.value = await api<TransferJob>(capabilities.route('readTransferJob', { id: id.value }), { background: true })
    } catch (e) {
      if (apiErrorCode(e) === 'NOT_FOUND') track(null)
      return
    }
  }
  if (job.value === null || isTransferRunning(job.value.phase)) timer = setTimeout(() => { void refresh() }, POLL_MS)
}

const stopWatch = watch(id, (next) => {
  if (next !== null && timer === null) void refresh()
})

onMounted(() => { void refresh() })
onUnmounted(() => {
  stopWatch()
  if (timer !== null) clearTimeout(timer)
  timer = null
})
</script>

<template>
  <KestrelUiAlert v-if="importing && !onTransferTab" class="transfer-notice" variant="info" live="off">
    {{ progress ? t('transfer.notice.progress', { settled: progress.settled, total: progress.total }) : t('transfer.notice.running') }}
    <NuxtLink to="/admin/system?tab=transfer" class="transfer-notice__link">{{ t('transfer.notice.open') }}</NuxtLink>
  </KestrelUiAlert>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .admin__main > .transfer-notice {
    flex: 0 0 auto;
    margin-block-end: var(--k-space-6);
  }

  .admin__main--flush > .transfer-notice {
    margin: var(--k-space-6) var(--k-space-6) 0;
  }

  .transfer-notice__link {
    margin-inline-start: var(--k-space-4);
    color: var(--k-accent);
    font-weight: var(--k-weight-semibold);
  }
}
</style>
