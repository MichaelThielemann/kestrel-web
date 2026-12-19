<script setup lang="ts">
import { publishAll, retryStale } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import type { BusyPort } from '#kestrel-admin/actions/types'
import { staleLines, staleProgressText } from '../utils/stale-messages'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useCollections } from '#kestrel-admin/composables/useCollections'
import { useStaleStatus } from '#kestrel-admin/composables/useStaleStatus'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const deps = useActionDeps()
const stale = useStaleStatus()
const { status, loadError, announcement, available, progress, files, robotsPolicy } = stale

const publishing = ref(false)
const retrying = ref(false)
const canRetry = computed(() => deps.capabilities.has('retryStalePages'))

const progressText = computed(() => (progress.value ? staleProgressText(t, progress.value) : ''))
const lines = computed(() => (status.value ? staleLines(t, status.value) : []))

const { collections } = useCollections()

function busyPort(flag: Ref<boolean>): BusyPort {
  return { setBusy: (on) => { flag.value = on }, busy: () => flag.value }
}

async function onPublishAll() {
  const result = await runAction(publishAll, { deps, ops: busyPort(publishing), collections: collections.value.map((entry) => entry.name) })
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
  <div class="delivery__section">
    <div class="delivery__section-head">
      <div class="ui-heading-help">
        <h2 class="delivery__section-title">{{ t('delivery.title') }}</h2>
        <KestrelUiFieldHelp :name="t('delivery.title')">{{ t('delivery.desc') }}</KestrelUiFieldHelp>
      </div>
      <KestrelUiButton type="button" size="sm" variant="secondary" icon="zap" :loading="publishing" @click="onPublishAll">{{ t('delivery.publishAll') }}</KestrelUiButton>
    </div>
    <template v-if="available">
      <p class="delivery-stale__live" role="status" aria-live="polite">{{ announcement }}</p>
      <div class="delivery-stale">
        <p v-if="loadError" class="delivery-stale__line" data-tone="failed" role="alert">
          <KestrelUiIcon name="triangle-alert" :size="16" />
          <span>{{ loadError }}</span>
        </p>
        <p v-for="line in lines" :key="line.tone" class="delivery-stale__line" :data-tone="line.tone">
          <KestrelUiIcon :name="line.icon" :size="16" />
          <span>{{ line.text }}</span>
        </p>
        <p v-if="progress" class="delivery-stale__progress-text">{{ progressText }}</p>
      </div>
      <KestrelUiProgress v-if="progress" :value="progress.percent" :label="t('delivery.progress')" :value-text="progressText" />
      <div v-if="canRetry && (status?.failed ?? 0) > 0" class="delivery-stale__actions">
        <KestrelUiButton type="button" size="sm" variant="secondary" icon="rotate-cw" :loading="retrying" @click="onRetry">{{ t('delivery.retryFailed') }}</KestrelUiButton>
      </div>
      <KestrelSystemDeliveryExports v-if="status" :exports="status.exports" :files="files" :robots-policy="robotsPolicy" />
    </template>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .delivery-stale__live { @include mixins.sr-only; }

  .delivery-stale {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);

    &__line {
      display: flex;
      align-items: flex-start;
      gap: var(--k-space-6);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text);

      > svg {
        flex: none;
        margin-top: 0.125rem;
      }

      &[data-tone='waiting'] > svg {
        color: var(--k-warning-text);
      }

      &[data-tone='failed'] > svg {
        color: var(--k-danger-text);
      }

      &[data-tone='current'] > svg {
        color: var(--k-success-text);
      }

      &[data-tone='unknown'] > svg {
        color: var(--k-text-secondary);
      }
    }

    &__progress-text {
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      color: var(--k-text-secondary);
    }

    &__actions {
      display: flex;
      justify-content: flex-start;
    }
  }
}
</style>
