<script setup lang="ts">
import type { ImageSizeRow, ImagesJob, ImagesStatus, MediaReconcileReport } from '#kestrel-admin/types/api'
import { imageSizes } from '#kestrel/blocks'
import { humanizeRelativeTime } from '#kestrel-admin/utils/humanize'
import { imagesRegisterAndSync, imagesRetryFailed, mediaReconcile, mediaReconcileDelete, previewPrune, prune, type PrunePreview } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { apiErrorText } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import type { DisplayText } from '#kestrel-admin/utils/display-text'

const { t, lang } = useT()
const variantFiles = (n: number) => t(`images.variantFiles_${pluralRule(lang.value, n)}`, { n })
const deps = useActionDeps()
const canSync = computed(() => deps.capabilities.has('registerImageSizes') && deps.capabilities.has('syncImages'))
const canPrune = computed(() => deps.capabilities.has('pruneImages'))
const canRetryFailed = computed(() => deps.capabilities.has('retryFailedImages'))
const canReconcileReport = computed(() => deps.capabilities.has('reconcileMediaReport'))
const canReconcileDelete = computed(() => deps.capabilities.has('reconcileMediaDelete'))

const status = ref<ImagesStatus | null>(null)
const loadError = ref<string | null>(null)

async function load(background = false) {
  try {
    status.value = await deps.api<ImagesStatus>(deps.capabilities.route('imagesStatus'), { background })
    loadError.value = null
  }
  catch (e) { loadError.value = apiErrorText(t, e, t('images.loadError')) }
}
await load()

const POLL_MS = 3000
let pollId: ReturnType<typeof setInterval> | null = null

function stopPolling() {
  if (pollId === null) return
  clearInterval(pollId)
  pollId = null
}
async function poll() {
  await load(true)
  if (status.value?.job?.state !== 'running') stopPolling()
}
function startPolling() {
  if (pollId !== null) return
  pollId = setInterval(() => { void poll() }, POLL_MS)
}

onMounted(() => { if (status.value?.job?.state === 'running') startPolling() })
onUnmounted(stopPolling)

const syncBusy = ref(false)
async function onSync() {
  const result = await runAction(imagesRegisterAndSync, {
    deps,
    sizes: imageSizes,
    ops: { setBusy: (on) => { syncBusy.value = on }, busy: () => syncBusy.value },
    refresh: load,
  })
  toastUnexpected(deps, result)
  startPolling()
}

const pruneTarget = ref<PrunePreview | null>(null)
const pruneBusy = ref(false)
const pruneError = ref<DisplayText | null>(null)

async function onPreviewPrune() {
  const r = await runAction(previewPrune, { deps })
  toastUnexpected(deps, r)
  if (r.ok && r.result) pruneTarget.value = r.result
}

function closePrune() {
  pruneTarget.value = null
  pruneError.value = null
}

async function onConfirmPrune() {
  if (!pruneTarget.value) return
  const r = await runAction(prune, {
    deps,
    sizes: pruneTarget.value.sizes,
    confirmed: true,
    ops: {
      setBusy: (on) => { pruneBusy.value = on },
      busy: () => pruneBusy.value,
      setError: (message) => { pruneError.value = message },
    },
    refresh: load,
  })
  toastUnexpected(deps, r)
  if (r.ok) closePrune()
}

const failedVariants = computed(() => status.value?.failed?.variants ?? 0)
const recentFailures = computed(() => status.value?.failed?.recent ?? [])

const retryBusy = ref(false)
const retryError = ref<DisplayText | null>(null)
const retryConfirmOpen = ref(false)

function closeRetry() {
  retryConfirmOpen.value = false
  retryError.value = null
}

async function onConfirmRetryFailed() {
  const r = await runAction(imagesRetryFailed, {
    deps,
    variants: failedVariants.value,
    confirmed: true,
    ops: {
      setBusy: (on) => { retryBusy.value = on },
      busy: () => retryBusy.value,
      setError: (message) => { retryError.value = message },
    },
    refresh: load,
  })
  toastUnexpected(deps, r)
  if (!r.ok) return
  closeRetry()
  startPolling()
}

const reconcileReport = ref<MediaReconcileReport | null>(null)
const reconcileBusy = ref(false)
const reconcileError = ref<DisplayText | null>(null)
const reconcileConfirmOpen = ref(false)
const orphanBlobs = computed(() => reconcileReport.value?.blobsWithoutRow ?? [])
const missingBlobs = computed(() => reconcileReport.value?.rowsWithoutBlob ?? [])

const reconcileOps = {
  setBusy: (on: boolean) => { reconcileBusy.value = on },
  busy: () => reconcileBusy.value,
  setError: (message: DisplayText | null) => { reconcileError.value = message },
}

async function runReconcileCheck() {
  const r = await runAction(mediaReconcile, { deps, ops: reconcileOps })
  toastUnexpected(deps, r)
  if (r.ok && r.result) {
    reconcileReport.value = r.result
    reconcileError.value = null
  }
}

async function onConfirmReconcileDelete() {
  const r = await runAction(mediaReconcileDelete, { deps, orphans: orphanBlobs.value.length, confirmed: true, ops: reconcileOps })
  toastUnexpected(deps, r)
  if (!r.ok) return
  reconcileConfirmOpen.value = false
  await runReconcileCheck()
}

type DeclaredSize = (typeof imageSizes)[number]

function sameSpec(row: ImageSizeRow, decl: DeclaredSize): boolean {
  return row.width === decl.width
    && (row.height ?? null) === (decl.height ?? null)
    && row.fit === decl.fit
    && row.format === decl.format
    && row.quality === decl.quality
}

const missingSizes = computed(() => imageSizes.filter((d) => !status.value?.sizes.some((e) => e.name === d.name)))
const conflictingSizes = computed(() => imageSizes.filter((d) => {
  const row = status.value?.sizes.find((e) => e.name === d.name)
  return !!row && row.source === 'config' && !sameSpec(row, d)
}))

const orphanedNames = computed(() => new Set(status.value?.orphaned.sizes ?? []))
const orphanCount = computed(() => status.value?.orphaned.sizes.length ?? 0)

const job = computed<ImagesJob | null>(() => status.value?.job ?? null)

const FIT_KEYS: Readonly<Record<string, string>> = { cover: 'images.fit.cover', contain: 'images.fit.contain', fill: 'images.fit.fill', inside: 'images.fit.inside', outside: 'images.fit.outside' }

function dimensions(row: ImageSizeRow): string {
  if (row.height) return `${row.width}×${row.height}`
  const key = FIT_KEYS[row.fit]
  return `${row.width} (${key === undefined ? row.fit : t(key)})`
}

function relative(ms: number | null): string { return ms === null ? '—' : humanizeRelativeTime(ms, lang.value) }
</script>

<template>
  <section class="images">
    <KestrelUiAlert v-if="loadError" variant="error"><KestrelUiMessageLines :text="loadError" /></KestrelUiAlert>

    <template v-else-if="status">
      <KestrelUiAlert v-if="missingSizes.length" variant="info">
        {{ t(`images.registryMissing_${pluralRule(lang, missingSizes.length)}`, { count: missingSizes.length }) }}
      </KestrelUiAlert>
      <KestrelUiAlert v-if="conflictingSizes.length" variant="warning">
        {{ t(`images.registryConflict_${pluralRule(lang, conflictingSizes.length)}`, { count: conflictingSizes.length }) }}: {{ conflictingSizes.map((d) => d.name).join(', ') }}
      </KestrelUiAlert>

      <KestrelUiAlert v-if="job && (job.state === 'running' || job.state === 'error')" :variant="job.state === 'error' ? 'error' : 'info'">
        <template v-if="job.state === 'error'">{{ t('images.jobFailed') }}<template v-if="job.error"> {{ job.error }}</template></template>
        <template v-else>{{ t('images.jobRunning', { done: job.done, total: job.total, failed: job.failed }) }} ({{ relative(job.startedAt) }})</template>
      </KestrelUiAlert>

      <div class="images__section">
        <div class="images__section-head">
          <KestrelUiHeadingHelp :name="t('images.title')">
            <h2 class="images__section-title">{{ t('images.title') }}</h2>
            <template #help>{{ t('images.desc') }}</template>
          </KestrelUiHeadingHelp>
          <div class="images__actions">
            <KestrelUiButton v-if="canSync" type="button" size="sm" variant="secondary" icon="rotate-cw" :loading="syncBusy" @click="onSync">{{ t('images.sync') }}</KestrelUiButton>
            <KestrelUiButton v-if="canPrune" type="button" size="sm" variant="secondary" icon="trash" :disabled="!orphanCount" @click="onPreviewPrune">{{ t('images.pruneOrphans') }}</KestrelUiButton>
          </div>
        </div>
        <p v-if="canPrune" class="images__desc">{{ t('images.pruneEffect') }}</p>
        <p v-if="orphanCount" class="images__orphan-hint">{{ t('images.orphanedSummary', { sizes: t(`images.orphanedSizes_${pluralRule(lang, orphanCount)}`, { n: orphanCount }), variants: variantFiles(status.orphaned.variants) }) }}</p>
      </div>

      <KestrelUiEmptyState v-if="!status.sizes.length" icon="image" :title="t('images.empty.title')" :description="t('images.empty.desc')" />
      <KestrelUiTable v-else :sticky="false" stack class="images__table">
        <template #head>
          <th scope="col">{{ t('images.colName') }}</th>
          <th scope="col">{{ t('images.colSize') }}</th>
          <th scope="col">{{ t('images.colSource') }}</th>
          <th scope="col">{{ t('images.colUsed') }}</th>
          <th scope="col" class="images__num">{{ t('images.colReady') }}</th>
          <th scope="col" class="images__num">{{ t('images.colPending') }}</th>
          <th scope="col" class="images__num">{{ t('images.colRetrying') }}</th>
          <th scope="col" class="images__num">{{ t('images.colFailed') }}</th>
        </template>
        <template #body>
          <tr v-for="row in status.sizes" :key="row.name" class="images__row" :class="{ 'images__row--orphaned': orphanedNames.has(row.name) }">
            <td>
              <KestrelUiIcon v-if="orphanedNames.has(row.name)" name="triangle-alert" :label="t('images.orphanedSize')" />
              {{ row.name }}
            </td>
            <td>{{ dimensions(row) }}</td>
            <td>{{ t(`images.source.${row.source}`) }}</td>
            <td>
              <KestrelUiBadge dot :variant="row.used ? 'success' : 'muted'">{{ row.used ? t('images.usedYes') : t('images.usedNo') }}</KestrelUiBadge>
            </td>
            <td class="images__num">{{ row.variants.done }}</td>
            <td class="images__num">{{ row.variants.pending }}</td>
            <td class="images__num">{{ row.variants.error }}</td>
            <td class="images__num">{{ row.variants.failed }}</td>
          </tr>
        </template>
      </KestrelUiTable>

      <div class="images__section">
        <div class="images__section-head">
          <KestrelUiHeadingHelp :name="t('images.failedTitle')">
            <h2 class="images__section-title">{{ t('images.failedTitle') }}</h2>
            <template #help>{{ t('images.failedDesc') }}</template>
          </KestrelUiHeadingHelp>
          <div class="images__actions">
            <KestrelUiButton v-if="canRetryFailed" type="button" size="sm" variant="secondary" icon="rotate-cw" :loading="retryBusy" :disabled="!failedVariants" @click="retryConfirmOpen = true">{{ t('images.retryFailed') }}</KestrelUiButton>
          </div>
        </div>
        <KestrelUiAlert v-if="retryError" variant="error"><KestrelUiMessageLines :text="retryError" /></KestrelUiAlert>
        <KestrelSystemImagesFailures :variants="failedVariants" :recent="recentFailures" />
      </div>

      <div class="images__section">
        <div class="images__section-head">
          <KestrelUiHeadingHelp :name="t('media.reconcile.title')">
            <h2 class="images__section-title">{{ t('media.reconcile.title') }}</h2>
            <template #help>{{ t('media.reconcile.desc') }}</template>
          </KestrelUiHeadingHelp>
          <div class="images__actions">
            <KestrelUiButton v-if="canReconcileReport" type="button" size="sm" variant="secondary" icon="rotate-cw" :loading="reconcileBusy" @click="runReconcileCheck">{{ t('media.reconcile.check') }}</KestrelUiButton>
            <KestrelUiButton v-if="canReconcileDelete" type="button" size="sm" variant="secondary" icon="trash" :disabled="!orphanBlobs.length" @click="reconcileConfirmOpen = true">{{ t('media.reconcile.delete') }}</KestrelUiButton>
          </div>
        </div>
        <p v-if="canReconcileDelete" class="images__desc">{{ t('media.reconcile.deleteEffect') }}</p>
        <KestrelUiAlert v-if="reconcileError" variant="error"><KestrelUiMessageLines :text="reconcileError" /></KestrelUiAlert>
        <template v-else-if="reconcileReport">
          <p v-if="!orphanBlobs.length && !missingBlobs.length" class="images__desc">{{ t('media.reconcile.clean') }}</p>
          <template v-else>
            <div v-if="orphanBlobs.length" class="images__reconcile-group">
              <p class="images__desc">{{ t(orphanBlobs.length === 1 ? 'media.reconcile.blobsWithoutRow_one' : 'media.reconcile.blobsWithoutRow_other', { count: orphanBlobs.length }) }}</p>
              <ul class="images__keys">
                <li v-for="key in orphanBlobs" :key="key">{{ key }}</li>
              </ul>
            </div>
            <div v-if="missingBlobs.length" class="images__reconcile-group">
              <p class="images__desc">{{ t(missingBlobs.length === 1 ? 'media.reconcile.rowsWithoutBlob_one' : 'media.reconcile.rowsWithoutBlob_other', { count: missingBlobs.length }) }}</p>
              <ul class="images__keys">
                <li v-for="key in missingBlobs" :key="key">{{ key }}</li>
              </ul>
              <p class="images__desc">{{ t('media.reconcile.rowsHint') }}</p>
            </div>
          </template>
        </template>
      </div>

    </template>

    <KestrelUiDialog :open="reconcileConfirmOpen" :title="t('media.reconcile.delete')" @update:open="(v) => { reconcileConfirmOpen = v }">
      <p>{{ t(orphanBlobs.length === 1 ? 'media.reconcile.deleteConfirm_one' : 'media.reconcile.deleteConfirm_other', { count: orphanBlobs.length }) }}</p>
      <template #footer>
        <KestrelUiButton variant="ghost" :disabled="reconcileBusy" @click="reconcileConfirmOpen = false">{{ t('common.cancel') }}</KestrelUiButton>
        <KestrelUiButton variant="danger-primary" :loading="reconcileBusy" @click="onConfirmReconcileDelete">{{ t('media.reconcile.delete') }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>

    <KestrelUiDialog :open="retryConfirmOpen" :title="t('images.retryFailed')" @update:open="(v) => { if (!v) closeRetry() }">
      <p>{{ t('images.retryFailedConfirm', { variants: failedVariants }) }}</p>
      <template #footer>
        <KestrelUiButton variant="ghost" :disabled="retryBusy" @click="closeRetry">{{ t('common.cancel') }}</KestrelUiButton>
        <KestrelUiButton variant="primary" :loading="retryBusy" @click="onConfirmRetryFailed">{{ t('images.retryFailed') }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>

    <KestrelUiDialog :open="pruneTarget !== null" :title="t('images.pruneOrphans')" @update:open="(v) => { if (!v) closePrune() }">
      <p v-if="pruneTarget">{{ t(`images.pruneConfirm_${pluralRule(lang, pruneTarget.sizes.length)}`, { sizes: pruneTarget.sizes.join(', '), variants: variantFiles(pruneTarget.variants) }) }}</p>
      <KestrelUiAlert v-if="pruneError" variant="error"><KestrelUiMessageLines :text="pruneError" /></KestrelUiAlert>
      <template #footer>
        <KestrelUiButton variant="ghost" :disabled="pruneBusy" @click="closePrune">{{ t('common.cancel') }}</KestrelUiButton>
        <KestrelUiButton variant="danger-primary" :loading="pruneBusy" @click="onConfirmPrune">{{ t('images.pruneOrphans') }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .images {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-10);
    min-height: 0;
    overflow: hidden;
    flex: 1 1 auto;

    &__section {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-6);
      flex: 0 0 auto;
    }
    &__section-head {
      @include mixins.section-head;
    }
    &__num {
      text-align: end;
      font-variant-numeric: tabular-nums;
    }

    &__section-title {
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
      font-weight: var(--k-weight-bold);
    }
    &__desc {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-6);
    }
    &__orphan-hint {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__reconcile-group {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
    }
    &__keys {
      list-style: none;
      margin: 0;
      padding: 0;
      max-height: 12rem;
      overflow: auto;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      word-break: break-all;
    }

    &__table {
      flex: 0 0 auto;
    }

    &__row--orphaned td:first-child {
      color: var(--k-warning-text);
    }
  }
}
</style>
