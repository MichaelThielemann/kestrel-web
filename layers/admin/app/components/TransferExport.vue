<script setup lang="ts">
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useT } from '#kestrel-admin/composables/useT'
import { useTransferExport } from '#kestrel-admin/composables/useTransferExport'
import { contentArea, isTransferRunning, transferAreaLabel, transferRefusalText } from '#kestrel-admin/utils/transfer'

const { t, lang } = useT()
const { formatSize, formatDateTime } = useAdminFormat()
const capabilities = useCapabilities()
const { collections } = useCollections()
const { locales } = useContentLocales()
const areaOf = (area: string) => transferAreaLabel(area, collections.value, t, lang.value)
const exporter = useTransferExport(areaOf)
const { job, busy, downloaded, error } = exporter

const content = ref<string[]>(collections.value.map((entry) => entry.name))
const media = ref(capabilities.has('listMedia'))
const users = ref(capabilities.has('listUsers'))
const chosenLocales = ref<string[]>([...locales.value])
const omitHiddenBlocks = ref(false)

const contentOptions = computed(() => collections.value.map((entry) => ({ value: entry.name, label: areaOf(contentArea(entry.name)) })))
const localeOptions = computed(() => locales.value.map((locale) => ({ value: locale, label: locale.toUpperCase() })))
const blockCollections = computed(() => collections.value.filter((entry) => entry.blocks.hideable === true || entry.blocks.publicReadsOmitHidden === true).map((entry) => entry.name))
const offersHiddenBlocks = computed(() => content.value.some((name) => blockCollections.value.includes(name)))
const nothingChosen = computed(() => content.value.length === 0 && !media.value && !users.value)
const running = computed(() => job.value !== null && isTransferRunning(job.value.phase))
const progress = computed(() => job.value?.progress ?? null)
const percent = computed(() => (progress.value === null || progress.value.total === 0 ? undefined : (progress.value.settled / progress.value.total) * 100))
const refusal = computed(() => (job.value?.failure ? transferRefusalText(job.value.failure, t, areaOf) : null))

function start() {
  const allLocales = chosenLocales.value.length === locales.value.length
  void exporter.start({ content: content.value, media: media.value, users: users.value, locales: allLocales ? [] : chosenLocales.value, omitHiddenBlocks: offersHiddenBlocks.value && omitHiddenBlocks.value })
}
</script>

<template>
  <KestrelUiPanel :title="t('transfer.export.title')">
    <template v-if="job === null">
      <p class="transfer-export__lead">{{ t('transfer.export.lead') }}</p>
      <KestrelUiFieldset v-if="contentOptions.length" :label="t('transfer.export.content')">
        <KestrelUiCheckboxGroup v-model="content" :options="contentOptions" :disabled="busy" />
      </KestrelUiFieldset>
      <KestrelUiFieldset :label="t('transfer.export.more')">
        <div class="ui-checkbox-group" role="group">
          <label v-if="capabilities.has('listMedia')" class="ui-checkbox-group__item"><KestrelUiCheckbox v-model="media" :disabled="busy" /><span>{{ t('transfer.area.media') }}</span></label>
          <label v-if="capabilities.has('listUsers')" class="ui-checkbox-group__item"><KestrelUiCheckbox v-model="users" :disabled="busy" /><span>{{ t('transfer.area.users') }}</span></label>
        </div>
      </KestrelUiFieldset>
      <KestrelUiFieldset v-if="localeOptions.length > 1" :label="t('transfer.export.locales')" :hint="t('transfer.export.localesHint')" hint-visible>
        <KestrelUiCheckboxGroup v-model="chosenLocales" :options="localeOptions" :disabled="busy" />
      </KestrelUiFieldset>
      <KestrelUiSwitch v-if="offersHiddenBlocks" v-model="omitHiddenBlocks" :label="t('transfer.export.omitHiddenBlocks')" :disabled="busy" />
      <p v-if="offersHiddenBlocks" class="transfer-export__hint">{{ omitHiddenBlocks ? t('transfer.export.omitHiddenBlocksOn') : t('transfer.export.omitHiddenBlocksOff') }}</p>
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      <div class="transfer-export__actions">
        <KestrelUiButton variant="primary" icon="download" :disabled="nothingChosen || chosenLocales.length === 0" :loading="busy" @click="start">{{ t('transfer.export.start') }}</KestrelUiButton>
      </div>
    </template>

    <template v-else-if="running">
      <KestrelUiProgress :value="percent" :label="t('transfer.export.progressLabel')" :value-text="progress ? t('transfer.export.progressText', { settled: progress.settled, total: progress.total }) : undefined" />
      <p class="transfer-export__status" aria-hidden="true">{{ job.phase === 'packing' ? t('transfer.export.packing') : progress ? t('transfer.export.progressText', { settled: progress.settled, total: progress.total }) : t('transfer.export.reading') }}</p>
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      <div class="transfer-export__actions">
        <KestrelUiButton variant="secondary" :loading="busy" @click="exporter.cancel">{{ t('transfer.export.cancel') }}</KestrelUiButton>
      </div>
    </template>

    <template v-else>
      <KestrelUiAlert v-if="job.phase === 'finished'" variant="success">
        <template #title>{{ t('transfer.export.ready') }}</template>
        {{ job.expiresAt ? t('transfer.export.readyUntil', { size: formatSize(job.size), until: formatDateTime(job.expiresAt) }) : t('transfer.export.readyText', { size: formatSize(job.size) }) }}
      </KestrelUiAlert>
      <KestrelUiAlert v-else-if="job.phase === 'failed'" variant="error">
        <template #title>{{ t('transfer.export.failed') }}</template>
        {{ refusal ?? t('transfer.refused.other') }}
      </KestrelUiAlert>
      <KestrelUiAlert v-else variant="info">{{ t('transfer.export.cancelled') }}</KestrelUiAlert>
      <KestrelUiProgress v-if="busy && job.parts > 1" :value="(downloaded / job.parts) * 100" :label="t('transfer.export.downloadLabel')" :value-text="t('transfer.export.downloadText', { done: downloaded, total: job.parts })" />
      <KestrelUiAlert v-if="error" variant="error"><KestrelUiMessageLines :text="error" /></KestrelUiAlert>
      <div class="transfer-export__actions">
        <KestrelUiButton v-if="job.phase === 'finished'" variant="primary" icon="download" :loading="busy" @click="exporter.download">{{ t('transfer.export.download') }}</KestrelUiButton>
        <KestrelUiButton variant="secondary" :disabled="busy" @click="exporter.reset">{{ t('transfer.export.again') }}</KestrelUiButton>
      </div>
    </template>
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

    &__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--k-space-8);
    }
  }
}
</style>
