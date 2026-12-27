<script setup lang="ts">
import { publishAll, retryStale } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import type { BusyPort } from '#kestrel-admin/actions/types'
import { languageName, staleLines, staleProgressText, staleStatusPill, undeliveredLines } from '../utils/stale-messages'
import { exportFormat } from '../utils/export-messages'
import { withheldGroups, withoutTextRows } from '../utils/withheld-messages'
import { deliveryNotes, failuresSaidByNotes } from '../utils/delivery-failures'
import { collectionTypeLabel } from '../utils/referrer-label'
import { failedBlockName, textNameIn } from '../utils/render-failure'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useStaleStatus } from '#kestrel-admin/composables/useStaleStatus'
import { useT } from '#kestrel-admin/composables/useT'
import { useLoadRetry } from '#kestrel-admin/composables/useLoadRetry'

const { t, lang } = useT()
const deps = useActionDeps()
const stale = useStaleStatus()
const {
  withheldOutputs,
  withoutText,
  failedOutputs,
  status,
  loadError,
  announcement,
  available,
  progress,
  files,
  robotsPolicy,
} = stale
const panel = ref<{ focusTitle: () => void } | null>(null)
const { reloading, recovered, reload } = useLoadRetry(stale.reload, () => loadError.value !== null, panel)

const publishing = ref(false)
const retrying = ref(false)
const canPublish = computed(() => deps.capabilities.has('publishAllPages'))
const canRetry = computed(() => deps.capabilities.has('retryStalePages'))
const canReadRules = computed(() => deps.capabilities.hasVerb('redirects', 'get'))

const progressText = computed(() => (progress.value ? staleProgressText(t, progress.value) : ''))
const saidByNotes = computed(() => status.value !== null && failuresSaidByNotes(status.value, failedOutputs.value))
const lines = computed(() =>
  status.value ? staleLines(t, status.value).filter((line) => !(saidByNotes.value && line.tone === 'failed')) : [],
)
const lineTone = { current: 'success', waiting: 'warning', failed: 'error', unknown: 'info' } as const
const pill = computed(() => staleStatusPill(t, status.value, { loadError: Boolean(loadError.value) }))

const { collections } = useCollections()
const { blocks } = useBlocks()
const canOpen = (type: string): boolean => deps.capabilities.hasVerb(type, 'readAny')
const canWrite = (type: string): boolean => deps.capabilities.hasVerb(type, 'update')
const savesCopy = (type: string): boolean => deps.capabilities.hasVerb(type, 'saveWorkingCopy')
const canRender = (type: string): boolean =>
  deps.capabilities.hasVerb(type, 'rerender') && deps.capabilities.hasVerb(type, 'publishStatus')
const typeLabel = (type: string): string =>
  collectionTypeLabel(
    collections.value.find((entry) => entry.name === type),
    type,
    lang.value,
  )
const blockName = computed(() =>
  failedBlockName(t, lang.value, [], Object.fromEntries(blocks.value.map((block) => [block.name, block]))),
)
const textName = (type: string) =>
  textNameIn(t, lang.value, collections.value.find((entry) => entry.name === type)?.fields, blocks.value)
const withheld = computed(() => withheldGroups(t, status.value, withheldOutputs.value, canOpen))
const notes = computed(() =>
  deliveryNotes(t, status.value, failedOutputs.value, {
    manages: deps.capabilities.has('eventsDeliveryStatus'),
    canOpen,
    canWrite,
    savesCopy,
    typeLabel,
    canRender,
    blockName: blockName.value,
    textName,
  }),
)

const retryAfter = computed(() =>
  saidByNotes.value && canRetry.value ? notes.value.findLast((note) => note.renders)?.key : undefined,
)

const undelivered = computed(() =>
  undeliveredLines(t, status.value, {
    type: typeLabel,
    locale: (locale) => languageName(lang.value, locale),
  }),
)
const undeliveredAt = computed(() =>
  status.value?.undelivered ? exportFormat(lang.value).time(status.value.undelivered.at) : '',
)

function busyPort(flag: Ref<boolean>): BusyPort {
  return {
    setBusy: (on) => {
      flag.value = on
    },
    busy: () => flag.value,
  }
}

async function onPublishAll() {
  const result = await runAction(publishAll, {
    deps,
    ops: busyPort(publishing),
    collections: collections.value.map((entry) => entry.name),
  })
  toastUnexpected(deps, result)
  if (result.ok) await stale.watch(result.result?.marked)
}

async function onRetry() {
  const result = await runAction(retryStale, { deps, ops: busyPort(retrying) })
  toastUnexpected(deps, result)
  if (result.ok) await stale.watch(result.result?.retried)
}
</script>

<template>
  <KestrelUiPanel ref="panel" :title="t('delivery.title')">
    <template #help>{{ t('delivery.desc') }}</template>
    <template v-if="pill" #status>
      <KestrelUiBadge :variant="pill.variant">{{ pill.text }}</KestrelUiBadge>
    </template>
    <template v-if="canPublish" #actions>
      <KestrelUiButton
        type="button"
        size="sm"
        variant="primary"
        icon="zap"
        :loading="publishing"
        @click="onPublishAll"
        >{{ t('delivery.publishAll') }}</KestrelUiButton
      >
    </template>
    <p v-if="canPublish" class="delivery-stale__effect">{{ t('delivery.publishAllEffect') }}</p>
    <template v-if="available">
      <p class="delivery-stale__live" role="status" aria-live="polite">{{ announcement }}</p>
      <KestrelUiLiveStatus :message="recovered" />
      <div class="delivery-stale">
        <KestrelUiAlert v-if="loadError" variant="error" class="delivery-stale__line" data-tone="failed">
          <KestrelUiMessageLines :text="loadError" />
          <template #actions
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
        <template v-for="line in lines" :key="line.tone">
          <KestrelUiNoteLine
            :tone="lineTone[line.tone]"
            :icon="line.icon"
            class="delivery-stale__line"
            :data-tone="line.tone"
            >{{ line.text }}</KestrelUiNoteLine
          >
          <div v-if="line.tone === 'failed' && canRetry" class="delivery-stale__actions">
            <KestrelUiButton
              type="button"
              size="sm"
              variant="secondary"
              icon="rotate-cw"
              :loading="retrying"
              @click="onRetry"
              >{{ t('delivery.retryFailed') }}</KestrelUiButton
            >
          </div>
        </template>
        <p v-if="progress" class="delivery-stale__progress-text">{{ progressText }}</p>
        <KestrelUiProgress
          v-if="progress"
          :value="progress.percent"
          :label="t('delivery.progress')"
          :value-text="progressText"
        />
      </div>
      <template v-for="note in notes" :key="note.key">
        <KestrelDeliveryNote
          :tone="note.tone"
          :text="note.text"
          :cause="note.cause"
          :visitors="note.visitors"
          :fix="note.fix"
          :server="note.server"
          :failure="note.failure"
          :rows="note.rows"
          :more="note.more"
        />
        <div v-if="note.key === retryAfter" class="delivery-stale__actions">
          <KestrelUiButton
            type="button"
            size="sm"
            variant="secondary"
            icon="rotate-cw"
            :loading="retrying"
            @click="onRetry"
            >{{ t('delivery.retryFailed') }}</KestrelUiButton
          >
        </div>
      </template>
      <KestrelDeliveryNote
        v-for="group in withheld"
        :key="group.reason"
        tone="info"
        :text="group.text"
        :rows="group.rows"
        :more="group.more"
      >
        <NuxtLink v-if="group.reason === 'redirected' && canReadRules" to="/admin/system?tab=redirects">{{
          t('redirects.note.open')
        }}</NuxtLink>
      </KestrelDeliveryNote>
      <div v-if="undelivered" class="delivery-stale__undelivered">
        <KestrelUiNoteLine tone="info" class="delivery-stale__note">{{
          t('delivery.undelivered', { at: undeliveredAt })
        }}</KestrelUiNoteLine>
        <ul class="delivery-stale__list">
          <li v-for="line in undelivered" :key="line.key">{{ line.text }}</li>
        </ul>
      </div>
    </template>
  </KestrelUiPanel>
  <KestrelSystemDeliveryExports
    v-if="available && status"
    :exports="status.exports"
    :files="files"
    :robots-policy="robotsPolicy"
    :without-text="withoutTextRows(withoutText, canOpen)"
  />
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .delivery-stale__live {
    @include mixins.sr-only;
  }

  .delivery-stale {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);

    &__effect {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__progress-text {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }

    &__undelivered {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__list {
      overflow-wrap: anywhere;
      display: flex;
      flex-direction: column;
      gap: var(--k-space-4);
      margin: 0;
      padding: 0 0 0 calc(var(--k-space-6) + 16px);
      list-style: none;
      color: var(--k-text);
    }

    &__actions {
      display: flex;
      justify-content: flex-start;
    }

    > .delivery-stale__actions {
      margin-block: var(--k-space-4);
    }
  }
}
</style>
