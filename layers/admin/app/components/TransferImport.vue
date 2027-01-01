<script setup lang="ts">
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useFeatures } from '#kestrel-admin/composables/useFeatures'
import { useT } from '#kestrel-admin/composables/useT'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { useTransferImport, type ImportChoice } from '#kestrel-admin/composables/useTransferImport'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import type { TransferMode } from '#kestrel-admin/types/api'
import {
  countsUnder,
  fileContents,
  isExpectedRefusal,
  leavesGaps,
  overwriteCountKey,
  replacesUnder,
  summaryTotal,
  transferAreaLabel,
} from '#kestrel-admin/utils/transfer'
import { pluralRule } from '#kestrel-admin/utils/validation-text'
import { importUploadQuestion, replaceUploadQuestion } from '../utils/questions'

const { t, lang } = useT()
const { formatSize, formatDateTime } = useAdminFormat()
const { collections } = useCollections()
const features = useFeatures()
const areaOf = (area: string) => transferAreaLabel(area, collections.value, t, lang.value)
const transfer = useTransferImport(areaOf)
const {
  job,
  file,
  sent,
  uploading,
  repeat,
  stopped,
  kept,
  keptName,
  comparing,
  replacing,
  openUploads,
  limited,
  discarding,
  busy,
  error,
  stale,
  items,
  problems,
  corrected,
  reportTotal,
  step,
  refusal,
  unreachable,
  reading,
  refused,
  signedOut,
} = transfer

const mode = ref<TransferMode>('migration')
const omitHiddenBlocks = ref(false)
const choice = reactive<ImportChoice>({
  conflictMode: 'skip',
  includeBroken: false,
  removeHiddenBlocks: false,
  removeUndeclared: false,
})
const modeModel = computed({
  get: () => mode.value,
  set: (value: string | null) => {
    if (value === 'migration' || value === 'import') mode.value = value
  },
})
const conflictModel = computed({
  get: () => choice.conflictMode,
  set: (value: string | null) => {
    if (value === 'skip' || value === 'overwrite' || value === 'stop') choice.conflictMode = value
  },
})
const fileInput = ref<{ open: () => void } | null>(null)
const confirming = ref(false)
const cancelling = ref(false)

const modeOptions = computed(() => [
  { value: 'migration', label: t('transfer.mode.migration') },
  { value: 'import', label: t('transfer.mode.import') },
])
const conflictOptions = computed(() =>
  (['skip', 'overwrite', 'stop'] as const).map((value) => ({ value, label: t(`transfer.conflict.${value}`) })),
)
const contents = computed(() => fileContents(job.value?.counts ?? null))
const offersOmit = computed(() => Object.keys(job.value?.omittableBlockFields ?? {}).length > 0)
const overwrites = computed(() => choice.conflictMode === 'overwrite')
const replacements = computed(() => (overwrites.value ? items.value.filter((item) => replacesUnder(item, choice)) : []))
const replaced = computed(() =>
  overwrites.value
    ? ((job.value ? countsUnder(job.value, choice).overwrite?.total[overwriteCountKey(choice)] : 0) ?? 0)
    : 0,
)
const gapsFix = computed(() => {
  const gapped = problems.value.filter(leavesGaps)
  const skipped = gapped.filter((item) => item.outcome === 'skipped').length
  if (gapped.length === 0) return null
  if (skipped === 0) return t('transfer.report.gapsFix.written')
  return t(skipped === gapped.length ? 'transfer.report.gapsFix.skipped' : 'transfer.report.gapsFix.both')
})
const incomplete = computed(
  () => (job.value ? countsUnder(job.value, choice).incomplete?.total[overwriteCountKey(choice)] : null) ?? null,
)
const cut = computed(() => reportTotal.value > items.value.length)
const broken = computed(
  () =>
    (job.value
      ? countsUnder(job.value, choice).broken?.total[
          choice.conflictMode === 'overwrite' ? 'skippedOverwrite' : 'skipped'
        ]
      : 0) ?? 0,
)
const hiddenBlocks = computed(() => Object.values(job.value?.hiddenBlocks ?? {}).reduce((sum, n) => sum + n, 0))
const undeclaredOption = computed(() => {
  const found = job.value?.undeclared
  if (!found) return null
  const overwrite = choice.conflictMode === 'overwrite'
  const stored = overwrite && found.entries > 0
  if (found.inFile[overwrite ? 'overwrite' : 'skip'].entries === 0)
    return stored ? 'transfer.checked.removeUndeclared' : null
  return stored ? 'transfer.checked.removeUndeclaredBoth' : 'transfer.checked.removeUndeclaredInFile'
})
const blocking = computed(() => job.value?.blocking ?? 0)
const blocked = computed(() => choice.conflictMode === 'stop' && job.value?.stopBlocked === true)
const stepText = computed(() =>
  job.value?.step
    ? t('transfer.importing.step', { current: job.value.step.current, total: job.value.step.total })
    : null,
)
const relinking = computed(() => job.value?.phase === 'relinking')
const planning = computed(
  () => job.value?.phase === 'importing' && job.value.step === null && (job.value.progress?.settled ?? 0) === 0,
)
const progress = computed(() => (relinking.value || planning.value ? null : (job.value?.progress ?? null)))
const progressLabel = computed(() => {
  if (relinking.value) return t('transfer.relinking.label')
  return planning.value ? t('transfer.importing.preparing') : t(`transfer.${step.value}.label`)
})
const percent = computed(() =>
  progress.value === null || progress.value.total === 0
    ? undefined
    : (progress.value.settled / progress.value.total) * 100,
)
const failedCount = computed(() => summaryTotal(job.value?.summary ?? null, 'failed'))
const reportColumns = computed(() => [
  'created',
  'updated',
  'unchanged',
  'skipped',
  'failed',
  ...(summaryTotal(job.value?.summary ?? null, 'cancelled') > 0 ? ['cancelled'] : []),
])

const panel = ref<{ focusTitle: () => void } | null>(null)
const recovered = ref('')
async function readAgain() {
  recovered.value = ''
  await transfer.readNow()
  if (unreachable.value !== null || job.value === null) return
  recovered.value = t('common.reloaded')
  await nextTick()
  panel.value?.focusTitle()
}
const cancelKind = computed(() =>
  step.value === 'importing' ? 'import' : step.value === 'checking' ? 'check' : 'discard',
)
const cancelKey = (key: string) =>
  cancelKind.value === 'import' ? `transfer.cancel.${key}` : `transfer.cancel.${cancelKind.value}.${key}`
const discarded = computed(() => step.value === 'cancelled' && job.value?.conflictMode === null)
const outcomeVariant = computed(() =>
  step.value === 'cancelled'
    ? 'info'
    : failedCount.value > 0
      ? 'warning'
      : problems.value.length + corrected.value.length > 0
        ? 'info'
        : 'success',
)
const outcomeTitle = computed(() => {
  if (step.value === 'cancelled') return t('transfer.report.cancelled')
  if (failedCount.value > 0) return t('transfer.report.partial')
  if (problems.value.length > 0) return t('transfer.report.doneWithNotes')
  return t(corrected.value.length > 0 ? 'transfer.report.doneCorrected' : 'transfer.report.done')
})
const refusedVariant = computed(() =>
  job.value?.failure && isExpectedRefusal(job.value.failure) ? 'warning' : 'error',
)
const uploadPercent = computed(() =>
  file.value === null || file.value.size === 0 ? 0 : (sent.value / file.value.size) * 100,
)

useUnsavedGuard(
  () => uploading.value,
  () => importUploadQuestion(t),
)

const openText = computed(() => {
  const open = replacing.value ?? kept.value
  if (open === null) return ''
  const amounts = { sent: formatSize(open.received), size: formatSize(open.size) }
  return keptName.value === null
    ? t('transfer.upload.open', amounts)
    : t('transfer.upload.openNamed', { name: keptName.value, ...amounts })
})

const ask = useConfirmQuestion()
watch(replacing, async (other) => {
  if (other === null) return
  if (await ask(replaceUploadQuestion(t, openText.value, file.value?.name ?? ''))) await transfer.replaceUpload()
  else transfer.keepUpload()
})

const ended = ref<'discarded' | 'completed' | null>(null)
const endedText = computed(() => (ended.value === null ? '' : t(`transfer.openUploads.${ended.value}`)))
function choose(files: File[]) {
  ended.value = null
  transfer.choose(files[0] ?? null)
}

function startUpload() {
  ended.value = null
  void transfer.upload()
}

const startButton = ref<{ focus: () => void } | null>(null)
async function stopUpload() {
  transfer.stopUpload()
  await nextTick()
  startButton.value?.focus()
}

async function discardUpload(id: string) {
  ended.value = null
  ended.value = await transfer.discard(id)
  if (ended.value === null) return
  await nextTick()
  startButton.value?.focus()
}

async function focusEnded() {
  if (step.value !== 'failed') return
  await nextTick()
  panel.value?.focusTitle()
}

async function check() {
  await transfer.check(mode.value, offersOmit.value && omitHiddenBlocks.value)
  await focusEnded()
}

async function confirm() {
  await transfer.confirm({ ...choice })
  if (error.value === null) confirming.value = false
  await focusEnded()
}

function closeConfirm() {
  confirming.value = false
  if (!stale.value) return
  stale.value = false
  error.value = null
}

async function cancel() {
  await transfer.cancel()
  cancelling.value = false
}

async function downloadReport() {
  const blob = await transfer.reportFile()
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
  <KestrelUiPanel ref="panel" :title="t('transfer.import.title')">
    <template #help>{{ t('transfer.import.help') }}</template>
    <KestrelUiLiveStatus :message="recovered" />
    <template v-if="step === 'choose'">
      <p class="transfer-import__lead">{{ t('transfer.import.lead') }}</p>
      <div class="transfer-import__file">
        <KestrelUiFileInput ref="fileInput" accept=".zip,.json,application/zip,application/json" @select="choose" />
        <KestrelUiButton variant="secondary" icon="file" @click="fileInput?.open()">{{
          file ? t('transfer.upload.other') : t('transfer.upload.choose')
        }}</KestrelUiButton>
        <span v-if="file" class="transfer-import__name">{{
          t('transfer.upload.chosen', { name: file.name, size: formatSize(file.size) })
        }}</span>
        <span v-else class="transfer-import__muted">{{ t('transfer.upload.none') }}</span>
      </div>
      <KestrelUiAlert v-if="error" :variant="limited ? 'warning' : 'error'"
        ><KestrelUiMessageLines :text="error"
      /></KestrelUiAlert>
      <KestrelUiAlert
        v-else-if="ended"
        :variant="ended === 'discarded' ? 'success' : 'info'"
        live="off"
        data-test="upload-discarded"
        >{{ endedText }}</KestrelUiAlert
      >
      <KestrelUiLiveStatus :message="endedText" />
      <KestrelTransferOpenUploads
        v-if="openUploads.length"
        :uploads="openUploads"
        :discarding="discarding"
        @discard="discardUpload"
      />
      <KestrelUiAlert v-else-if="kept" variant="info" :live="stopped ? 'auto' : 'off'" data-test="upload-kept">
        <template v-if="stopped" #title>{{ t('transfer.upload.stopped') }}</template>
        {{ openText }} {{ t('transfer.upload.kept', { until: formatDateTime(kept.expiresAt) }) }}
      </KestrelUiAlert>
      <KestrelUiAlert v-else-if="stopped" variant="info">{{ t('transfer.upload.stopped') }}</KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton
          ref="startButton"
          variant="primary"
          icon="upload"
          :disabled="file === null"
          :loading="comparing"
          @click="startUpload"
          >{{ t('transfer.upload.start') }}</KestrelUiButton
        >
      </div>
    </template>

    <template v-else-if="step === 'uploading'">
      <KestrelUiProgress
        :value="uploadPercent"
        :label="t('transfer.upload.progressLabel')"
        :value-text="t('transfer.upload.progressText', { sent: formatSize(sent), size: formatSize(file?.size ?? 0) })"
      />
      <p class="transfer-import__muted" aria-hidden="true">
        {{ t('transfer.upload.progressText', { sent: formatSize(sent), size: formatSize(file?.size ?? 0) }) }}
      </p>
      <KestrelUploadBusyNote :retry="repeat" />
      <KestrelUiAlert variant="info" live="off">{{ t('transfer.upload.stay') }}</KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton variant="secondary" @click="stopUpload">{{ t('transfer.upload.stop') }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="step === 'staged'">
      <p class="transfer-import__lead">{{ t('transfer.staged.lead') }}</p>
      <KestrelUiFactList>
        <template v-for="{ area, n } in contents" :key="area">
          <dt>{{ areaOf(area) }}</dt>
          <dd>{{ t(`transfer.staged.entries_${pluralRule(lang, n)}`, { n }) }}</dd>
        </template>
      </KestrelUiFactList>
      <KestrelUiField :label="t('transfer.mode.label')" :hint="t(`transfer.mode.${mode}Hint`)" hint-visible>
        <template #default="f"
          ><KestrelUiSelect v-model="modeModel" :options="modeOptions" :disabled="busy" v-bind="f"
        /></template>
      </KestrelUiField>
      <KestrelUiSwitch
        v-if="offersOmit"
        v-model="omitHiddenBlocks"
        :label="t('transfer.staged.omitHiddenBlocks')"
        :disabled="busy"
      />
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton variant="primary" icon="check" :loading="busy" @click="check">{{
          t('transfer.staged.check')
        }}</KestrelUiButton>
        <KestrelUiButton variant="ghost" :disabled="busy" @click="transfer.reset">{{
          t('transfer.again')
        }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="step === 'checking' || step === 'importing'">
      <KestrelUiProgress
        :value="percent"
        :label="progressLabel"
        :value-text="
          progress ? t('transfer.progressText', { settled: progress.settled, total: progress.total }) : undefined
        "
      />
      <p class="transfer-import__muted" aria-hidden="true">
        {{
          progress ? t('transfer.progressText', { settled: progress.settled, total: progress.total }) : progressLabel
        }}
        <template v-if="step === 'importing' && stepText"> · {{ stepText }}</template>
      </p>
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      <KestrelSessionExpiredNotice v-if="signedOut" />
      <KestrelUiAlert v-else-if="unreachable" variant="error">
        <KestrelUiMessageLines :text="unreachable" />
        <template v-if="!refused" #actions>
          <KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="reading"
            @click="readAgain"
            >{{ t('common.retry') }}</KestrelUiButton
          >
        </template>
      </KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton variant="secondary" :disabled="busy" @click="cancelling = true">{{
          t(cancelKey('open'))
        }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="step === 'checked'">
      <p class="transfer-import__lead">{{ t(`transfer.checked.lead.${job?.mode ?? 'migration'}`) }}</p>
      <KestrelTransferImportSummary
        :summary="job?.summary ?? null"
        :columns="['new', 'unchanged', 'changed', 'conflict', 'invalid']"
        :area-of="areaOf"
        :label="t('transfer.checked.summary')"
      />
      <template v-if="problems.length">
        <h3 class="transfer-entries__heading">{{ t('transfer.checked.problems') }}</h3>
        <KestrelTransferEntryList
          :items="problems"
          :total="cut ? 0 : problems.length"
          :area-of="areaOf"
          :choice="choice"
        />
        <p v-if="cut" class="transfer-import__muted">{{ t('transfer.report.partialList', { n: reportTotal }) }}</p>
      </template>
      <KestrelUiField
        :label="t('transfer.conflict.label')"
        :hint="t(`transfer.conflict.${choice.conflictMode}Hint`)"
        hint-visible
      >
        <template #default="f"
          ><KestrelUiSelect v-model="conflictModel" :options="conflictOptions" :disabled="busy" v-bind="f"
        /></template>
      </KestrelUiField>
      <label v-if="broken > 0" class="transfer-import__check"
        ><KestrelUiCheckbox v-model="choice.includeBroken" :disabled="busy" /><span>{{
          t('transfer.checked.includeBroken')
        }}</span></label
      >
      <label v-if="choice.conflictMode === 'overwrite' && hiddenBlocks > 0" class="transfer-import__check"
        ><KestrelUiCheckbox v-model="choice.removeHiddenBlocks" :disabled="busy" /><span>{{
          t('transfer.checked.removeHiddenBlocks')
        }}</span></label
      >
      <label v-if="undeclaredOption" class="transfer-import__check"
        ><KestrelUiCheckbox v-model="choice.removeUndeclared" :disabled="busy" /><span>{{
          t(undeclaredOption)
        }}</span></label
      >
      <KestrelUiAlert v-if="overwrites && replaced > 0" variant="warning" live="off">{{
        t(replaced === 1 ? 'transfer.confirm.replaced_one' : 'transfer.confirm.replaced_other', { n: replaced })
      }}</KestrelUiAlert>
      <KestrelUiAlert v-if="blocked" variant="warning" live="off"
        ><KestrelUiMessageLines
          :text="{
            message: t(blocking === 1 ? 'transfer.checked.stopBlocked_one' : 'transfer.checked.stopBlocked_other', {
              n: blocking,
            }),
            fix: t('transfer.checked.stopBlocked.fix'),
          }"
      /></KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton variant="primary" :disabled="blocked" @click="confirming = true">{{
          t('transfer.checked.import')
        }}</KestrelUiButton>
        <KestrelUiButton variant="ghost" :disabled="busy" @click="cancelling = true">{{
          t(cancelKey('open'))
        }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="discarded">
      <KestrelUiAlert variant="info">
        <template #title>{{ t('transfer.report.discarded') }}</template>
        {{ t('transfer.report.nothingWritten') }}
      </KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton variant="primary" @click="transfer.reset">{{ t('transfer.import.again') }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="step === 'finished' || step === 'cancelled'">
      <KestrelUiAlert :variant="outcomeVariant">
        <template #title>{{ outcomeTitle }}</template>
        <template v-if="step === 'cancelled'">{{ t('transfer.report.cancelledKept') }}</template>
        {{ job?.mode === 'migration' ? t('transfer.confirm.migrationDates') : t('transfer.report.kept') }}
      </KestrelUiAlert>
      <KestrelTransferImportSummary
        :summary="job?.summary ?? null"
        :columns="reportColumns"
        :area-of="areaOf"
        :label="t('transfer.report.summary')"
      />
      <template v-if="problems.length">
        <h3 class="transfer-entries__heading">{{ t('transfer.report.problems') }}</h3>
        <KestrelUiFixLine v-if="gapsFix" :fix="gapsFix" />
        <KestrelTransferEntryList :items="problems" :total="cut ? 0 : problems.length" :area-of="areaOf" />
      </template>
      <template v-if="corrected.length">
        <h3 class="transfer-entries__heading">{{ t('transfer.report.corrected') }}</h3>
        <KestrelTransferEntryList
          :items="corrected"
          :total="cut ? 0 : corrected.length"
          :area-of="areaOf"
          corrected-only
        />
      </template>
      <p v-if="cut && problems.length + corrected.length > 0" class="transfer-import__muted">
        {{ t('transfer.report.partialList', { n: reportTotal }) }}
      </p>
      <div class="transfer-import__actions">
        <KestrelUiButton
          v-if="step === 'finished' && failedCount > 0"
          variant="primary"
          icon="refresh"
          :loading="busy"
          @click="transfer.retry"
          >{{ t('transfer.report.retry') }}</KestrelUiButton
        >
        <KestrelUiButton variant="secondary" icon="download" :disabled="busy" @click="downloadReport">{{
          t('transfer.report.download')
        }}</KestrelUiButton>
        <KestrelUiButton variant="ghost" :disabled="busy" @click="transfer.reset">{{
          t('transfer.import.again')
        }}</KestrelUiButton>
      </div>
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
    </template>

    <template v-else>
      <KestrelUiAlert :variant="refusedVariant">
        <template #title>{{
          t(job?.failure?.reason === 'file-missing' ? 'transfer.import.failed.file-missing' : 'transfer.import.failed')
        }}</template>
        <KestrelUiMessageLines :text="refusal ?? t('transfer.refused.other')" />
      </KestrelUiAlert>
      <div class="transfer-import__actions">
        <KestrelUiButton variant="primary" @click="transfer.reset">{{ t('transfer.import.again') }}</KestrelUiButton>
      </div>
    </template>

    <KestrelTransferImportConfirm
      :open="confirming"
      :mode="job?.mode ?? 'migration'"
      :choice="choice"
      :replaced="replaced"
      :replacements="replacements"
      :area-of="areaOf"
      :broken="broken"
      :hidden-blocks="hiddenBlocks"
      :undeclared="job?.undeclared ?? null"
      :incomplete="incomplete"
      :revisions="features.has('revisions')"
      :busy="busy"
      :error="confirming ? error : null"
      :stale="stale"
      @close="closeConfirm"
      @confirm="confirm"
    />
    <KestrelUiDialog
      :open="cancelling"
      :title="t(cancelKey('title'))"
      :description="step === 'importing' ? t('transfer.cancel.importing') : t('transfer.cancel.checking')"
      :locked="busy"
      @update:open="
        (open) => {
          if (!open && !busy) cancelling = false
        }
      "
    >
      <template #footer>
        <KestrelUiDialogCancel :disabled="busy" :label="t('transfer.cancel.keep')" @cancel="cancelling = false" />
        <KestrelUiButton variant="danger-primary" :loading="busy" @click="cancel">{{
          t(cancelKey('confirm'))
        }}</KestrelUiButton>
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
