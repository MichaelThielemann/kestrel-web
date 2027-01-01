<script setup lang="ts">
import { useUnsavedInput } from '#kestrel-admin/composables/useUnsavedInput'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'
import { useTransferExport, type ExportChoice } from '#kestrel-admin/composables/useTransferExport'
import { exportQuestion } from '../utils/questions'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import {
  contentArea,
  isExpectedRefusal,
  isTransferRunning,
  listsRefusedEntries,
  transferAreaLabel,
  transferFailureDisplay,
  transferFailureText,
} from '#kestrel-admin/utils/transfer'

const { t, lang } = useT()
const { formatSize, formatDateMinute } = useAdminFormat()
const capabilities = useCapabilities()
const { collections } = useCollections()
const { locales } = useContentLocales()
const areaOf = (area: string) => transferAreaLabel(area, collections.value, t, lang.value)
const exporter = useTransferExport(areaOf)
const { job, busy, downloaded, saved, error, expected, unreachable, reading, refused: unreadable, signedOut } = exporter
const { hiddenBlocks, asking, unanswered } = exporter

const content = ref<string[]>(collections.value.map((entry) => entry.name))
const media = ref(capabilities.has('listMedia'))
const users = ref(capabilities.has('listUsers'))
const chosenLocales = ref<string[]>([...locales.value])
const omitHiddenBlocks = ref(false)
const starting = ref(false)
const locked = computed(() => busy.value || starting.value)
const actions = useTemplateRef<HTMLElement>('actions')

const contentOptions = computed(() =>
  collections.value.map((entry) => ({ value: entry.name, label: areaOf(contentArea(entry.name)) })),
)
const localeOptions = computed(() => locales.value.map((locale) => ({ value: locale, label: locale.toUpperCase() })))
const nothingChosen = computed(() => content.value.length === 0 && !media.value && !users.value)
const showsHiddenBlocks = computed(() => hiddenBlocks.value !== 'none' || (asking.value && omitHiddenBlocks.value))
const running = computed(() => !unreadable.value && job.value !== null && isTransferRunning(job.value.phase))
const progress = computed(() => job.value?.progress ?? null)
const percent = computed(() =>
  job.value?.phase === 'packing' || progress.value === null || progress.value.total === 0
    ? undefined
    : (progress.value.settled / progress.value.total) * 100,
)
const refused = computed(() => {
  const failure = job.value?.failure
  return failure !== null && failure !== undefined && isExpectedRefusal(failure)
})
const refusal = computed(() => {
  const failed = job.value
  return failed?.failure
    ? transferFailureDisplay(
        failed.failure,
        transferFailureText(failed.failure, t, areaOf, 'export', formatDateMinute),
        failed.id,
        t,
      )
    : null
})

function choice(omit: boolean): ExportChoice {
  const allLocales = chosenLocales.value.length === locales.value.length
  return {
    content: [...content.value],
    media: media.value,
    users: users.value,
    locales: allLocales ? [] : [...chosenLocales.value],
    omitHiddenBlocks: omit,
  }
}

const stopDescribing = watch(
  () =>
    job.value === null && !nothingChosen.value && chosenLocales.value.length > 0 ? JSON.stringify(choice(false)) : null,
  (key) => exporter.describe(key === null ? null : choice(false)),
  { immediate: true },
)
const stopForgetting = watch(omitHiddenBlocks, (omit) => {
  if (!omit) exporter.forgetOmitRefusal()
})
onUnmounted(() => {
  stopDescribing()
  stopForgetting()
})

async function start() {
  if (starting.value) return
  starting.value = true
  try {
    if (omitHiddenBlocks.value) await exporter.settled()
    const nothingToOmit = !asking.value && hiddenBlocks.value === 'none'
    await exporter.start(choice(omitHiddenBlocks.value && !nothingToOmit))
  } finally {
    starting.value = false
  }
}

async function retryDescribe() {
  await exporter.describeAgain()
  if (unanswered.value !== null) return
  await nextTick()
  actions.value?.parentElement?.querySelector<HTMLElement>('[role="switch"], .transfer-export__actions button')?.focus()
}

const unsaved = () => job.value?.phase === 'finished' && !saved.value
useUnsavedGuard(
  () => running.value || unsaved(),
  () => exportQuestion(t, { running: running.value, leaving: true }),
)

const panel = useTemplateRef<{ focusTitle: () => void }>('panel')
const recovered = ref('')
async function readAgain() {
  recovered.value = ''
  await exporter.readNow()
  if (job.value === null) return
  if (unreachable.value === null) recovered.value = t('common.reloaded')
  else if (!unreadable.value) return
  await nextTick()
  panel.value?.focusTitle()
}

const ask = useConfirmQuestion()
async function again() {
  if (unsaved() && !(await ask(exportQuestion(t)))) return
  exporter.reset()
}

const offered = JSON.stringify(choice(false))
useUnsavedInput(() => JSON.stringify(choice(false)) !== offered || omitHiddenBlocks.value)
</script>

<template>
  <KestrelUiPanel ref="panel" :title="t('transfer.export.title')">
    <template #help>{{ t('transfer.export.help') }}</template>
    <template v-if="job === null">
      <p class="transfer-export__lead">{{ t('transfer.export.lead') }}</p>
      <KestrelUiFieldset v-if="contentOptions.length" :label="t('transfer.export.content')">
        <KestrelUiCheckboxGroup v-model="content" :options="contentOptions" :disabled="locked" />
      </KestrelUiFieldset>
      <KestrelUiFieldset :label="t('transfer.export.more')">
        <div class="ui-checkbox-group" role="group">
          <KestrelUiCheckbox
            v-if="capabilities.has('listMedia')"
            v-model="media"
            :label="t('transfer.area.media')"
            :disabled="locked"
          />
          <KestrelUiCheckbox
            v-if="capabilities.has('listUsers')"
            v-model="users"
            :label="t('transfer.area.users')"
            :disabled="locked"
          />
        </div>
      </KestrelUiFieldset>
      <KestrelUiFieldset
        v-if="localeOptions.length > 1"
        :label="t('transfer.export.locales')"
        :hint="t('transfer.export.localesHint')"
        hint-visible
      >
        <KestrelUiCheckboxGroup v-model="chosenLocales" :options="localeOptions" :disabled="locked" />
      </KestrelUiFieldset>
      <KestrelUiSwitch
        v-if="showsHiddenBlocks"
        v-model="omitHiddenBlocks"
        :label="t('transfer.export.omitHiddenBlocks')"
        :disabled="locked"
      />
      <p v-if="showsHiddenBlocks" class="transfer-export__hint">
        {{ omitHiddenBlocks ? t('transfer.export.omitHiddenBlocksOn') : t('transfer.export.omitHiddenBlocksOff') }}
      </p>
      <KestrelUiAlert v-if="unanswered" variant="warning" data-test="export-describe-failed">
        <KestrelUiMessageLines :text="unanswered" />
        <template #actions
          ><KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="asking"
            data-test="export-describe-retry"
            @click="retryDescribe"
            >{{ t('common.retry') }}</KestrelUiButton
          ></template
        >
      </KestrelUiAlert>
      <p v-if="nothingChosen || chosenLocales.length === 0" class="transfer-export__hint">
        {{ nothingChosen ? t('transfer.export.chooseArea') : t('transfer.export.chooseLocale') }}
      </p>
      <KestrelUiAlert v-if="error" :variant="expected ? 'warning' : 'error'"
        ><KestrelUiMessageLines :text="error"
      /></KestrelUiAlert>
      <div ref="actions" class="transfer-export__actions">
        <KestrelUiButton
          variant="primary"
          icon="download"
          :disabled="nothingChosen || chosenLocales.length === 0"
          :loading="locked"
          @click="start"
          >{{ t('transfer.export.start') }}</KestrelUiButton
        >
      </div>
    </template>

    <template v-else-if="unreadable">
      <KestrelUiAlert v-if="unreachable" variant="warning" data-test="export-unreachable">
        <KestrelUiMessageLines :text="unreachable" />
      </KestrelUiAlert>
      <div class="transfer-export__actions">
        <KestrelUiButton variant="secondary" @click="again">{{ t('transfer.export.again') }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="running">
      <KestrelUiProgress
        :value="percent"
        :label="t('transfer.export.progressLabel')"
        :value-text="
          job.phase === 'packing'
            ? t('transfer.export.packing')
            : progress
              ? t('transfer.export.progressText', { settled: progress.settled, total: progress.total })
              : undefined
        "
      />
      <p class="transfer-export__status" aria-hidden="true">
        {{
          job.phase === 'packing'
            ? t('transfer.export.packing')
            : progress
              ? t('transfer.export.progressText', { settled: progress.settled, total: progress.total })
              : t('transfer.export.reading')
        }}
      </p>
      <KestrelUiAlert v-if="error" :variant="expected ? 'warning' : 'error'"
        ><KestrelUiMessageLines :text="error"
      /></KestrelUiAlert>
      <KestrelSessionExpiredNotice v-if="signedOut" />
      <KestrelUiAlert v-else-if="unreachable" variant="error" data-test="export-unreachable">
        <KestrelUiMessageLines :text="unreachable" />
        <template #actions>
          <KestrelUiButton
            type="button"
            variant="secondary"
            size="sm"
            icon="rotate-cw"
            :loading="reading"
            data-test="export-read-retry"
            @click="readAgain"
            >{{ t('common.retry') }}</KestrelUiButton
          >
        </template>
      </KestrelUiAlert>
      <div class="transfer-export__actions">
        <KestrelUiButton variant="secondary" :loading="busy" @click="exporter.cancel">{{
          t('transfer.export.cancel')
        }}</KestrelUiButton>
      </div>
    </template>

    <template v-else>
      <KestrelUiAlert v-if="job.phase === 'finished'" variant="success">
        <template #title>{{ t('transfer.export.ready') }}</template>
        {{
          job.expiresAt
            ? t('transfer.export.readyUntil', { size: formatSize(job.size), until: formatDateMinute(job.expiresAt) })
            : t('transfer.export.readyText', { size: formatSize(job.size) })
        }}
      </KestrelUiAlert>
      <KestrelUiAlert v-else-if="job.phase === 'failed'" :variant="refused ? 'warning' : 'error'">
        <template #title>{{ refused ? t('transfer.export.refused') : t('transfer.export.failed') }}</template>
        <KestrelUiMessageLines :text="refusal ?? t('transfer.refused.other')" />
      </KestrelUiAlert>
      <KestrelUiAlert v-else variant="info">{{ t('transfer.export.cancelled') }}</KestrelUiAlert>
      <KestrelTransferExportRefused
        v-if="job.phase === 'failed' && listsRefusedEntries(job.failure?.reason)"
        :job-id="job.id"
        :area-of="areaOf"
      />
      <template v-if="busy && job.parts > 1">
        <KestrelUiProgress
          :value="(downloaded / job.parts) * 100"
          :label="t('transfer.export.downloadLabel')"
          :value-text="t('transfer.export.downloadText', { done: downloaded, total: job.parts })"
        />
        <p class="transfer-export__status" aria-hidden="true">
          {{ t('transfer.export.downloadText', { done: downloaded, total: job.parts }) }}
        </p>
      </template>
      <KestrelUiAlert v-if="error" :variant="expected ? 'warning' : 'error'"
        ><KestrelUiMessageLines :text="error"
      /></KestrelUiAlert>
      <div class="transfer-export__actions">
        <KestrelUiButton
          v-if="job.phase === 'finished'"
          variant="primary"
          icon="download"
          :loading="busy"
          @click="exporter.download"
          >{{ t('transfer.export.download') }}</KestrelUiButton
        >
        <KestrelUiButton variant="secondary" :disabled="busy" @click="again">{{
          t('transfer.export.again')
        }}</KestrelUiButton>
      </div>
    </template>
    <KestrelUiLiveStatus :message="recovered" />
  </KestrelUiPanel>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .transfer-export {
    &__lead,
    &__hint,
    &__status {
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__hint {
      font-size: var(--k-text-sm);
      line-height: var(--k-leading-sm);
    }

    &__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-8);
    }
  }
}
</style>
