<script setup lang="ts">
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { useT } from '#kestrel-admin/composables/useT'

const { t } = useT()
const capabilities = useCapabilities()
const canExport = computed(() => capabilities.has('startTransferExport'))
const canImport = computed(() => capabilities.has('createTransferUpload'))
</script>

<template>
  <section class="transfer">
    <KestrelTransferExport v-if="canExport" />
    <KestrelUiPanel v-else :title="t('transfer.export.title')">
      <p class="transfer__denied">{{ t('transfer.export.denied') }}</p>
    </KestrelUiPanel>
    <KestrelTransferImport v-if="canImport" />
    <KestrelUiPanel v-else :title="t('transfer.import.title')">
      <p class="transfer__denied">{{ t('transfer.import.denied') }}</p>
    </KestrelUiPanel>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .transfer {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden auto;

    &__denied {
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }
  }
}
</style>
