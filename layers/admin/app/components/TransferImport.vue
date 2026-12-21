<script setup lang="ts">
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'
import { useT } from '#kestrel-admin/composables/useT'
import { useTransferImport, type ImportChoice } from '#kestrel-admin/composables/useTransferImport'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { contentArea, isTransferReplacement, summaryTotal, transferAreaLabel, type TransferMode } from '#kestrel-admin/utils/transfer'

const { t, lang } = useT()
const { formatSize } = useAdminFormat()
const { collections } = useCollections()
const features = useFeatures()
const areaOf = (area: string) => transferAreaLabel(area, collections.value, t, lang.value)
const transfer = useTransferImport(areaOf)
const { job, file, sent, uploading, busy, error, items, problems, reportTotal, step, refusal } = transfer

const mode = ref<TransferMode>('migration')
const omitHiddenBlocks = ref(false)
const choice = reactive<ImportChoice>({ conflictMode: 'skip', includeBroken: false, removeHiddenBlocks: false })
const modeModel = computed({ get: () => mode.value, set: (value: string | null) => { if (value === 'migration' || value === 'import') mode.value = value } })
const conflictModel = computed({ get: () => choice.conflictMode, set: (value: string | null) => { if (value === 'skip' || value === 'overwrite' || value === 'stop') choice.conflictMode = value } })
const fileInput = ref<{ open: () => void } | null>(null)
const confirming = ref(false)
const cancelling = ref(false)

const modeOptions = computed(() => [{ value: 'migration', label: t('transfer.mode.migration') }, { value: 'import', label: t('transfer.mode.import') }])
const conflictOptions = computed(() => (['skip', 'overwrite', 'stop'] as const).map((value) => ({ value, label: t(`transfer.conflict.${value}`) })))
const fileAreas = computed(() => {
  const counts = job.value?.counts
  if (!counts) return []
  const content = Object.entries(counts.content).map(([name, n]) => ({ area: contentArea(name), n }))
  return [...content, { area: 'media', n: counts.media }, { area: 'users', n: counts.users }].filter((entry) => entry.n > 0)
})
const blockCollections = computed(() => collections.value.filter((entry) => entry.blocks.hideable === true || entry.blocks.publicReadsOmitHidden === true).map((entry) => entry.name))
const offersOmit = computed(() => Object.keys(job.value?.counts?.content ?? {}).some((name) => blockCollections.value.includes(name)))
const replacements = computed(() => items.value.filter((item) => isTransferReplacement(item, choice)))
const replaced = computed(() => (reportTotal.value > items.value.length ? summaryTotal(job.value?.summary ?? null, 'changed', 'conflict') : replacements.value.length))
const broken = computed(() => problems.value.filter((item) => (item.problems.broken?.length ?? 0) > 0).length)
const hiddenBlocks = computed(() => Object.values(job.value?.hiddenBlocks ?? {}).reduce((sum, n) => sum + n, 0))
const blocked = computed(() => choice.conflictMode === 'stop' && summaryTotal(job.value?.summary ?? null, 'changed', 'conflict', 'invalid') > 0)
const progress = computed(() => job.value?.progress ?? null)
const percent = computed(() => (progress.value === null || progress.value.total === 0 ? undefined : (progress.value.settled / progress.value.total) * 100))
const failedCount = computed(() => summaryTotal(job.value?.summary ?? null, 'failed'))
const uploadPercent = computed(() => (file.value === null || file.value.size === 0 ? 0 : (sent.value / file.value.size) * 100))

useUnsavedGuard(() => uploading.value, () => t('transfer.upload.leave'))
function onBeforeUnload(event: BeforeUnloadEvent) {
  if (uploading.value) event.preventDefault()
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onUnmounted(() => window.removeEventListener('beforeunload', onBeforeUnload))

function choose(files: File[]) {
  file.value = files[0] ?? null
  error.value = null
}

async function confirm() {
  await transfer.confirm({ ...choice })
  if (error.value === null) confirming.value = false
}

async function cancel() {
  await transfer.cancel()
  cancelling.value = false
}

async function downloadReport() {
  const blob = await transfer.reportFile().catch(() => null)
  if (blob === null) return
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `kestrel-import-report-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <KestrelUiPanel :title="t('transfer.import.title')">
    <template v-if="step === 'choose'">
      <p class="transfer-import__lead">{{ t('transfer.import.lead') }}</p>
      <div class="transfer-import__file">
        <KestrelUiFileInput ref="fileInput" accept=".zip,.json,application/zip,application/json" @select="choose" />
        <KestrelUiButton variant="secondary" icon="file" @click="fileInput?.open()">{{ file ? t('transfer.upload.other') : t('transfer.upload.choose') }}</KestrelUiButton>
        <span v-if="file" class="transfer-import__name">{{ t('transfer.upload.chosen', { name: file.name, size: formatSize(file.size) }) }}</span>
        <span v-else class="transfer-import__muted">{{ t('transfer.upload.none') }}</span>
      </div>
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton variant="primary" icon="upload" :disabled="file === null" @click="transfer.upload">{{ t('transfer.upload.start') }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="step === 'uploading'">
      <KestrelUiProgress :value="uploadPercent" :label="t('transfer.upload.progressLabel')" :value-text="t('transfer.upload.progressText', { sent: formatSize(sent), size: formatSize(file?.size ?? 0) })" />
      <p class="transfer-import__muted" aria-hidden="true">{{ t('transfer.upload.progressText', { sent: formatSize(sent), size: formatSize(file?.size ?? 0) }) }}</p>
      <KestrelUiAlert variant="info" live="off">{{ t('transfer.upload.stay') }}</KestrelUiAlert>
    </template>

    <template v-else-if="step === 'staged'">
      <p class="transfer-import__lead">{{ t('transfer.staged.lead') }}</p>
      <ul class="transfer-import__areas">
        <li v-for="entry in fileAreas" :key="entry.area">{{ t('transfer.staged.area', { area: areaOf(entry.area), n: entry.n }) }}</li>
      </ul>
      <KestrelUiField :label="t('transfer.mode.label')" :hint="t(`transfer.mode.${mode}Hint`)" hint-visible>
        <template #default="f"><KestrelUiSelect v-model="modeModel" :options="modeOptions" :disabled="busy" v-bind="f" /></template>
      </KestrelUiField>
      <KestrelUiSwitch v-if="offersOmit" v-model="omitHiddenBlocks" :label="t('transfer.staged.omitHiddenBlocks')" :disabled="busy" />
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton variant="primary" icon="check" :loading="busy" @click="transfer.check(mode, offersOmit && omitHiddenBlocks)">{{ t('transfer.staged.check') }}</KestrelUiButton>
        <KestrelUiButton variant="ghost" :disabled="busy" @click="transfer.reset">{{ t('transfer.again') }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="step === 'checking' || step === 'importing'">
      <KestrelUiProgress :value="percent" :label="t(`transfer.${step}.label`)" :value-text="progress ? t('transfer.progressText', { settled: progress.settled, total: progress.total }) : undefined" />
      <p class="transfer-import__muted" aria-hidden="true">
        {{ progress ? t('transfer.progressText', { settled: progress.settled, total: progress.total }) : t(`transfer.${step}.label`) }}
        <template v-if="step === 'importing' && job?.wave !== null && job?.wave !== undefined"> · {{ t('transfer.importing.wave', { n: job.wave + 1 }) }}</template>
      </p>
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton variant="secondary" :disabled="busy" @click="cancelling = true">{{ t('transfer.cancel.open') }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="step === 'checked'">
      <p class="transfer-import__lead">{{ t(`transfer.checked.lead.${job?.mode ?? 'migration'}`) }}</p>
      <KestrelTransferImportSummary :summary="job?.summary ?? null" :columns="['new', 'unchanged', 'changed', 'conflict', 'invalid']" :area-of="areaOf" :label="t('transfer.checked.summary')" />
      <template v-if="problems.length">
        <h3 class="transfer-import__heading">{{ t('transfer.checked.problems') }}</h3>
        <KestrelTransferEntryList :items="problems" :total="problems.length" :area-of="areaOf" />
      </template>
      <KestrelUiField :label="t('transfer.conflict.label')" :hint="t(`transfer.conflict.${choice.conflictMode}Hint`)" hint-visible>
        <template #default="f"><KestrelUiSelect v-model="conflictModel" :options="conflictOptions" :disabled="busy" v-bind="f" /></template>
      </KestrelUiField>
      <label v-if="broken > 0" class="transfer-import__check"><KestrelUiCheckbox v-model="choice.includeBroken" :disabled="busy" /><span>{{ t('transfer.checked.includeBroken') }}</span></label>
      <label v-if="choice.conflictMode === 'overwrite' && hiddenBlocks > 0" class="transfer-import__check"><KestrelUiCheckbox v-model="choice.removeHiddenBlocks" :disabled="busy" /><span>{{ t('transfer.checked.removeHiddenBlocks') }}</span></label>
      <KestrelUiAlert v-if="choice.conflictMode === 'overwrite' && replaced > 0" variant="warning" live="off">{{ t(replaced === 1 ? 'transfer.confirm.replaced_one' : 'transfer.confirm.replaced_other', { n: replaced }) }}</KestrelUiAlert>
      <KestrelUiAlert v-if="blocked" variant="warning" live="off">{{ t('transfer.checked.stopBlocked') }}</KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton variant="primary" :disabled="blocked" @click="confirming = true">{{ t('transfer.checked.import') }}</KestrelUiButton>
        <KestrelUiButton variant="ghost" :disabled="busy" @click="cancelling = true">{{ t('transfer.cancel.open') }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="step === 'finished' || step === 'cancelled'">
      <KestrelUiAlert :variant="step === 'cancelled' ? 'info' : failedCount > 0 || problems.length > 0 ? 'warning' : 'success'">
        <template #title>{{ step === 'cancelled' ? t('transfer.report.cancelled') : failedCount > 0 ? t('transfer.report.partial') : t('transfer.report.done') }}</template>
        {{ job?.mode === 'migration' ? t('transfer.confirm.migrationDates') : t('transfer.report.kept') }}
      </KestrelUiAlert>
      <KestrelTransferImportSummary :summary="job?.summary ?? null" :columns="['created', 'updated', 'unchanged', 'skipped', 'failed']" :area-of="areaOf" :label="t('transfer.report.summary')" />
      <template v-if="problems.length">
        <h3 class="transfer-import__heading">{{ t('transfer.report.problems') }}</h3>
        <KestrelTransferEntryList :items="problems" :total="problems.length" :area-of="areaOf" />
      </template>
      <div class="transfer-import__actions">
        <KestrelUiButton v-if="step === 'finished' && failedCount > 0" variant="primary" icon="refresh" :loading="busy" @click="transfer.retry">{{ t('transfer.report.retry') }}</KestrelUiButton>
        <KestrelUiButton variant="secondary" icon="download" :disabled="busy" @click="downloadReport">{{ t('transfer.report.download') }}</KestrelUiButton>
        <KestrelUiButton variant="ghost" :disabled="busy" @click="transfer.reset">{{ t('transfer.import.again') }}</KestrelUiButton>
      </div>
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      <p v-if="reportTotal > 1000" class="transfer-import__muted">{{ t('transfer.report.partialList', { n: reportTotal }) }}</p>
    </template>

    <template v-else>
      <KestrelUiAlert variant="error">
        <template #title>{{ t('transfer.import.failed') }}</template>
        {{ refusal ?? t('transfer.refused.other') }}
      </KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton variant="primary" @click="transfer.reset">{{ t('transfer.import.again') }}</KestrelUiButton>
      </div>
    </template>

    <KestrelTransferImportConfirm :open="confirming" :mode="job?.mode ?? 'migration'" :choice="choice" :replaced="replaced" :replacements="replacements" :area-of="areaOf" :broken="broken" :hidden-blocks="hiddenBlocks" :revisions="features.has('revisions')" :busy="busy" :error="confirming ? error : null" @close="confirming = false" @confirm="confirm" />
    <KestrelUiDialog :open="cancelling" :title="t('transfer.cancel.title')" :description="step === 'importing' ? t('transfer.cancel.importing') : t('transfer.cancel.checking')" :locked="busy" @update:open="(open) => { if (!open && !busy) cancelling = false }">
      <template #footer>
        <KestrelUiButton variant="ghost" :disabled="busy" @click="cancelling = false">{{ t('transfer.cancel.keep') }}</KestrelUiButton>
        <KestrelUiButton variant="danger-primary" :loading="busy" @click="cancel">{{ t('transfer.cancel.confirm') }}</KestrelUiButton>
      </template>
    </KestrelUiDialog>
  </KestrelUiPanel>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .transfer-import {
    &__lead,
    &__muted {
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__file {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-6) var(--k-space-8);
    }

    &__name {
      overflow-wrap: anywhere;
    }

    &__areas {
      margin: 0;
      padding-inline-start: var(--k-space-12);
    }

    &__heading {
      margin: var(--k-space-4) 0 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
    }

    &__check {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-6);
    }

    &__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-8);
    }
  }
}
</style>
