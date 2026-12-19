<script setup lang="ts">
import { exportMedia, repairPublicMedia } from '#kestrel-admin/actions/system'
import { toastUnexpected } from '#kestrel-admin/actions/steps/notify'
import { runAction } from '#kestrel-core/app/utils/actions'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const deps = useActionDeps()

const exporting = ref(false)
const repairing = ref(false)

async function onExportMedia() {
  const result = await runAction(exportMedia, { deps, ops: { setBusy: (on) => { exporting.value = on }, busy: () => exporting.value } })
  toastUnexpected(deps, result)
}

async function onRepairPublicMedia() {
  const result = await runAction(repairPublicMedia, { deps, ops: { setBusy: (on) => { repairing.value = on }, busy: () => repairing.value } })
  toastUnexpected(deps, result)
}
</script>

<template>
  <section class="delivery">
    <KestrelSystemDeliveryStale />
    <div v-if="deps.capabilities.has('repairPublicMedia')" class="delivery__section">
      <div class="delivery__section-head">
        <KestrelUiHeadingHelp :name="t('delivery.repairPublic')">
          <h2 class="delivery__section-title">{{ t('delivery.repairPublic') }}</h2>
          <template #help>{{ t('delivery.repairPublicDesc') }}</template>
        </KestrelUiHeadingHelp>
        <KestrelUiButton type="button" size="sm" variant="secondary" icon="rotate-cw" :loading="repairing" @click="onRepairPublicMedia">{{ t('delivery.repairPublic') }}</KestrelUiButton>
      </div>
      <p class="delivery__desc">{{ t('delivery.repairPublicEffect') }}</p>
    </div>
    <div v-if="deps.capabilities.has('exportMedia')" class="delivery__section">
      <div class="delivery__section-head">
        <KestrelUiHeadingHelp :name="t('delivery.exportTitle')">
          <h2 class="delivery__section-title">{{ t('delivery.exportTitle') }}</h2>
          <template #help><KestrelInlineCodeText :text="t('delivery.exportDesc')" /></template>
        </KestrelUiHeadingHelp>
        <KestrelUiButton type="button" size="sm" variant="secondary" icon="download" :loading="exporting" @click="onExportMedia">{{ t('delivery.export') }}</KestrelUiButton>
      </div>
    </div>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .delivery {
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
    }
    &__section-head {
      @include mixins.section-head;
    }
    &__desc {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
    &__section-title {
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
      font-weight: var(--k-weight-bold);
    }
  }
}
</style>
