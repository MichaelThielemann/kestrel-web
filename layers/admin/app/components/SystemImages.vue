<script setup lang="ts">
import type { ImageSizeRow, ImagesJob, ImagesStatus } from '#kestrel-admin/types/api'
import { imageSizes } from '#kestrel/blocks'
import { imagesFailedPill, imagesSizesPill } from '#kestrel-admin/utils/images-pill'
import { humanizeRelativeTime } from '#kestrel-admin/utils/humanize'
import {
  imagesRegisterAndSync,
  imagesRetryFailed,
  previewPrune,
  prune,
  type PrunePreview,
} from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { apiErrorDisplay } from '#kestrel-admin/utils/api-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'
import { reasonText } from '#kestrel-admin/utils/reason-text'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import { useSystemAttention } from '#kestrel-admin/composables/useSystemAttention'
import type { DisplayText } from '#kestrel-admin/utils/display-text'
import { formatDimensions } from '../utils/dimensions'

const { t, lang } = useT()
const variantFiles = (n: number) => t(`images.variantFiles_${pluralRule(lang.value, n)}`, { n })
const deps = useActionDeps()
const attention = useSystemAttention()
const canSync = computed(() => deps.capabilities.has('registerImageSizes') && deps.capabilities.has('syncImages'))
const canPrune = computed(() => deps.capabilities.has('pruneImages'))
const canRetryFailed = computed(() => deps.capabilities.has('retryFailedImages'))

const status = ref<ImagesStatus | null>(null)
const loadError = ref<DisplayText | null>(null)

let latest = 0
async function load(background = false) {
  const mine = ++latest
  const sent = attention.begin('images')
  try {
    const next = await deps.api<ImagesStatus>(deps.capabilities.route('imagesStatus'), { background })
    if (mine !== latest) return
    status.value = next
    sent.answer(next)
    loadError.value = null
  } catch (e) {
    sent.failed(e)
    if (mine === latest) loadError.value = apiErrorDisplay(t, e, t('images.loadError'))
  }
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
  if (loadError.value === null && status.value?.job?.state !== 'running') stopPolling()
}
function startPolling() {
  if (pollId !== null) return
  pollId = setInterval(() => {
    void poll()
  }, POLL_MS)
}

onMounted(() => {
  if (loadError.value !== null || status.value?.job?.state === 'running') startPolling()
})
onUnmounted(stopPolling)

const panel = ref<{ focusTitle: () => void } | null>(null)
const { reloading, recovered, reload } = useLoadRetry(
  async () => {
    await load()
    if (loadError.value !== null || status.value?.job?.state === 'running') startPolling()
  },
  () => loadError.value !== null,
  panel,
)

const syncBusy = ref(false)
async function onSync() {
  const result = await runAction(imagesRegisterAndSync, {
    deps,
    sizes: imageSizes,
    ops: {
      setBusy: (on) => {
        syncBusy.value = on
      },
      busy: () => syncBusy.value,
    },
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
      setBusy: (on) => {
        pruneBusy.value = on
      },
      busy: () => pruneBusy.value,
      setError: (message) => {
        pruneError.value = message
      },
    },
    refresh: load,
  })
  toastUnexpected(deps, r)
  if (r.ok) closePrune()
}

const failedVariants = computed(() => status.value?.failed.variants ?? 0)
const recentFailures = computed(() => status.value?.failed.recent ?? [])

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
      setBusy: (on) => {
        retryBusy.value = on
      },
      busy: () => retryBusy.value,
      setError: (message) => {
        retryError.value = message
      },
    },
    refresh: load,
  })
  toastUnexpected(deps, r)
  if (!r.ok) return
  closeRetry()
  startPolling()
}

type DeclaredSize = (typeof imageSizes)[number]

function sameSpec(row: ImageSizeRow, decl: DeclaredSize): boolean {
  return (
    row.width === decl.width &&
    (row.height ?? null) === (decl.height ?? null) &&
    row.fit === decl.fit &&
    row.format === decl.format &&
    row.quality === decl.quality
  )
}

const missingSizes = computed(() => imageSizes.filter((d) => !status.value?.sizes.some((e) => e.name === d.name)))
const conflictingSizes = computed(() =>
  imageSizes.filter((d) => {
    const row = status.value?.sizes.find((e) => e.name === d.name)
    return !!row && row.source === 'config' && !sameSpec(row, d)
  }),
)

const orphanedNames = computed(() => new Set(status.value?.orphaned.sizes ?? []))
const orphanCount = computed(() => status.value?.orphaned.sizes.length ?? 0)

const job = computed<ImagesJob | null>(() => status.value?.job ?? null)
const jobFailure = computed(() =>
  reasonText(t, { step: 'images.job', details: { reason: job.value?.reason ?? undefined } }),
)
const notes = computed(
  () =>
    missingSizes.value.length > 0 ||
    conflictingSizes.value.length > 0 ||
    job.value?.state === 'running' ||
    job.value?.state === 'error' ||
    canPrune.value ||
    orphanCount.value > 0,
)

const pendingVariants = computed(() => (status.value?.sizes ?? []).reduce((sum, row) => sum + row.variants.pending, 0))
const sizesPill = computed(() =>
  imagesSizesPill(t, {
    jobState: job.value?.state ?? null,
    conflicts: conflictingSizes.value.length,
    orphaned: orphanCount.value,
    pending: pendingVariants.value,
  }),
)
const failedPill = computed(() => imagesFailedPill(t, failedVariants.value))
const syncing = computed(() => syncBusy.value || job.value?.state === 'running')

const FIT_KEYS: Readonly<Record<string, string>> = {
  cover: 'images.fit.cover',
  contain: 'images.fit.contain',
  fill: 'images.fit.fill',
  inside: 'images.fit.inside',
  outside: 'images.fit.outside',
}

function dimensions(row: ImageSizeRow): string {
  if (row.height) return formatDimensions(row.width, row.height)
  const key = FIT_KEYS[row.fit]
  return `${row.width} (${key === undefined ? row.fit : t(key)})`
}

function relative(ms: number | null): string {
  return ms === null ? '—' : humanizeRelativeTime(ms, lang.value)
}
</script>

<template>
  <section class="images">
    <KestrelUiLiveStatus :message="recovered" />
    <KestrelUiPanel v-if="loadError" :title="t('images.title')">
      <KestrelUiAlert variant="error">
        <KestrelUiMessageLines :text="loadError" />
        <template #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="reloading"
            data-test="images-retry"
            @click="reload"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>
    </KestrelUiPanel>

    <template v-else-if="status">
      <KestrelUiPanel ref="panel" :title="t('images.title')" flush>
        <template #help>{{ t('images.desc') }}</template>
        <template #status>
          <KestrelUiBadge :variant="sizesPill.variant">{{ sizesPill.text }}</KestrelUiBadge>
        </template>
        <template v-if="canSync || canPrune" #actions>
          <KestrelUiButton
            v-if="canSync"
            type="button"
            size="sm"
            variant="primary"
            icon="rotate-cw"
            :loading="syncing"
            :disabled="syncing"
            @click="onSync"
            >{{ t('images.sync') }}</KestrelUiButton
          >
          <KestrelUiButton
            v-if="canPrune"
            type="button"
            size="sm"
            variant="secondary"
            icon="trash"
            :disabled="!orphanCount || syncing"
            @click="onPreviewPrune"
            >{{ t('images.pruneOrphans') }}</KestrelUiButton
          >
        </template>
        <div v-if="notes" class="images__notes">
          <KestrelUiAlert v-if="missingSizes.length" variant="info">
            {{ t(`images.registryMissing_${pluralRule(lang, missingSizes.length)}`, { count: missingSizes.length }) }}
            <KestrelUiFixLine v-if="canSync" :fix="t('images.registryMissing.fix')" />
          </KestrelUiAlert>
          <KestrelUiAlert v-if="conflictingSizes.length" variant="warning">
            {{
              t(`images.registryConflict_${pluralRule(lang, conflictingSizes.length)}`, {
                count: conflictingSizes.length,
              })
            }}: {{ conflictingSizes.map((d) => d.name).join(', ') }}
          </KestrelUiAlert>
          <KestrelUiAlert
            v-if="job && (job.state === 'running' || job.state === 'error')"
            :variant="job.state === 'error' ? 'error' : 'info'"
          >
            <template v-if="job.state === 'error'">
              {{ t('images.jobFailed') }}
              <KestrelUiFailureLines :cause="jobFailure?.message ?? t('images.jobFailedHint')" :fix="jobFailure?.fix" />
            </template>
            <template v-else
              >{{ t('images.jobRunning', { done: job.done, total: job.total, failed: job.failed }) }} ({{
                relative(job.startedAt)
              }})</template
            >
          </KestrelUiAlert>
          <p v-if="canPrune" class="images__desc">{{ t('images.pruneEffect') }}</p>
          <p v-if="orphanCount" class="images__orphan-hint">
            {{
              t('images.orphanedSummary', {
                sizes: t(`images.orphanedSizes_${pluralRule(lang, orphanCount)}`, { n: orphanCount }),
                variants: variantFiles(status.orphaned.variants),
              })
            }}
          </p>
        </div>
        <KestrelUiEmptyState
          v-if="!status.sizes.length"
          icon="image"
          :title="t('images.empty.title')"
          :description="t('images.empty.desc')"
        />
        <KestrelUiTableScroll v-else :label="t('images.title')">
          <KestrelUiTable :sticky="false" stack class="images__table">
            <template #head>
              <th scope="col">{{ t('images.colName') }}</th>
              <th scope="col">{{ t('images.colSize') }}</th>
              <th scope="col">{{ t('images.colSource') }}</th>
              <th scope="col">{{ t('images.colUsed') }}</th>
              <th scope="col" data-numeric>{{ t('images.colReady') }}</th>
              <th scope="col" data-numeric>{{ t('images.colPending') }}</th>
              <th scope="col" data-numeric>{{ t('images.colRetrying') }}</th>
              <th scope="col" data-numeric>{{ t('images.colFailed') }}</th>
            </template>
            <template #body>
              <tr
                v-for="row in status.sizes"
                :key="row.name"
                class="images__row"
                :class="{ 'images__row--orphaned': orphanedNames.has(row.name) }"
              >
                <td class="ui-table__cell--code">
                  <KestrelUiIcon
                    v-if="orphanedNames.has(row.name)"
                    name="triangle-alert"
                    :label="t('images.orphanedSize')"
                  />
                  <KestrelUiClipped :text="row.name" limited />
                </td>
                <td>{{ dimensions(row) }}</td>
                <td>{{ t(`images.source.${row.source}`) }}</td>
                <td>
                  <KestrelUiBadge dot :variant="row.used ? 'success' : 'muted'">{{
                    row.used ? t('images.usedYes') : t('images.usedNo')
                  }}</KestrelUiBadge>
                </td>
                <td data-numeric>{{ row.variants.done }}</td>
                <td data-numeric>{{ row.variants.pending }}</td>
                <td data-numeric>{{ row.variants.error }}</td>
                <td data-numeric>{{ row.variants.failed }}</td>
              </tr>
            </template>
          </KestrelUiTable>
        </KestrelUiTableScroll>
      </KestrelUiPanel>

      <KestrelUiPanel :title="t('images.failedTitle')" flush>
        <template #help>{{ t('images.failedDesc') }}</template>
        <template #status>
          <KestrelUiBadge :variant="failedPill.variant">{{ failedPill.text }}</KestrelUiBadge>
        </template>
        <template v-if="canRetryFailed" #actions>
          <KestrelUiButton
            type="button"
            size="sm"
            variant="secondary"
            icon="rotate-cw"
            :loading="retryBusy"
            :disabled="!failedVariants"
            :aria-label="t('images.retryFailedLabel')"
            @click="retryConfirmOpen = true"
            >{{ t('images.retryFailedShort') }}</KestrelUiButton
          >
        </template>
        <div v-if="retryError" class="images__notes">
          <KestrelUiAlert variant="error"><KestrelUiMessageLines :text="retryError" /></KestrelUiAlert>
        </div>
        <KestrelSystemImagesFailures :variants="failedVariants" :recent="recentFailures" />
      </KestrelUiPanel>

      <KestrelSystemMediaStrip />
      <KestrelSystemMediaReconcile />
    </template>

    <KestrelUiDialog
      :open="retryConfirmOpen"
      :title="
        t(
          pluralRule(lang, failedVariants) === 'one' ? 'images.retryFailedTitle_one' : 'images.retryFailedTitle_other',
          { n: failedVariants },
        )
      "
      :locked="retryBusy"
      @update:open="
        (v) => {
          if (!v) closeRetry()
        }
      "
    >
      <p>{{ t('images.retryFailedConfirm') }}</p>
      <template #footer>
        <KestrelUiDialogCancel :disabled="retryBusy" @cancel="closeRetry" />
        <KestrelUiButton variant="primary" :loading="retryBusy" @click="onConfirmRetryFailed">{{
          t(
            pluralRule(lang, failedVariants) === 'one'
              ? 'images.retryFailedAction_one'
              : 'images.retryFailedAction_other',
            { n: failedVariants },
          )
        }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>

    <KestrelSystemImagesPruneDialog
      :target="pruneTarget"
      :busy="pruneBusy"
      :error="pruneError"
      @close="closePrune"
      @confirm="onConfirmPrune"
    />
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .images {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden auto;
    flex: 1 1 auto;

    &__notes {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
      padding: var(--k-space-8) var(--k-space-12);
    }
    &__desc,
    &__orphan-hint {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__row--orphaned td:first-child {
      color: var(--k-warning-text);
    }
  }
}
</style>
