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
  const result = await runAction(exportMedia, {
    deps,
    ops: {
      setBusy: (on) => {
        exporting.value = on
      },
      busy: () => exporting.value,
    },
  })
  toastUnexpected(deps, result)
}

async function onRepairPublicMedia() {
  const result = await runAction(repairPublicMedia, {
    deps,
    ops: {
      setBusy: (on) => {
        repairing.value = on
      },
      busy: () => repairing.value,
    },
  })
  toastUnexpected(deps, result)
}
</script>

<template>
  <div class="delivery">
    <KestrelSystemDeliveryStale />
    <KestrelUiPanel v-if="deps.capabilities.has('repairPublicMedia')" :title="t('delivery.repairPanelTitle')">
      <template #help>{{ t('delivery.repairPublicDesc') }}</template>
      <template #actions>
        <KestrelUiButton
          type="button"
          size="sm"
          variant="secondary"
          icon="rotate-cw"
          :loading="repairing"
          @click="onRepairPublicMedia"
          >{{ t('delivery.repairPublic') }}</KestrelUiButton
        >
      </template>
      <p class="delivery__effect">{{ t('delivery.repairPublicEffect') }}</p>
    </KestrelUiPanel>
    <KestrelUiPanel v-if="deps.capabilities.has('exportMedia')" :title="t('delivery.exportTitle')">
      <template #help><KestrelInlineCodeText :text="t('delivery.exportDesc')" /></template>
      <template #actions>
        <KestrelUiButton
          type="button"
          size="sm"
          variant="secondary"
          icon="download"
          :loading="exporting"
          @click="onExportMedia"
          >{{ t('delivery.export') }}</KestrelUiButton
        >
      </template>
    </KestrelUiPanel>
  </div>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .delivery {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden auto;
    flex: 1 1 auto;

    &__effect {
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
  }
}
</style>
