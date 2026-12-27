<script setup lang="ts">
import type { OpenTransferUpload } from '../types/api'
import { useAdminFormat } from '#kestrel-admin/composables/useAdminFormat'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ uploads: readonly OpenTransferUpload[]; discarding: string | null }>()
const emit = defineEmits<{ discard: [id: string] }>()
const { t } = useT()
const { formatSize, formatDateTime } = useAdminFormat()
</script>

<template>
  <section class="transfer-open-uploads" data-test="open-uploads" aria-labelledby="transfer-open-uploads-title">
    <h3 id="transfer-open-uploads-title" class="transfer-open-uploads__title">{{ t('transfer.openUploads.title') }}</h3>
    <p class="transfer-open-uploads__note">{{ t('transfer.openUploads.note') }}</p>
    <KestrelUiRowList>
      <li v-for="upload in uploads" :key="upload.id" class="transfer-open-uploads__row">
        <span class="transfer-open-uploads__text">
          <span>{{
            t('transfer.upload.progressText', { sent: formatSize(upload.received), size: formatSize(upload.size) })
          }}</span>
          <span class="transfer-open-uploads__note">{{
            t('transfer.openUploads.started', { time: formatDateTime(upload.createdAt) })
          }}</span>
        </span>
        <KestrelUiButton
          variant="secondary"
          :loading="discarding === upload.id"
          :disabled="discarding !== null && discarding !== upload.id"
          :aria-label="
            t('transfer.openUploads.discardName', {
              time: formatDateTime(upload.createdAt),
              size: formatSize(upload.size),
            })
          "
          @click="emit('discard', upload.id)"
          >{{ t('transfer.openUploads.discard') }}</KestrelUiButton
        >
      </li>
    </KestrelUiRowList>
  </section>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .transfer-open-uploads {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-4);

    &__title {
      margin: 0;
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
      font-weight: var(--k-weight-semibold);
    }

    &__note {
      margin: 0;
      color: var(--k-text-secondary);
      font-size: var(--k-text-md);
      line-height: var(--k-leading-md);
    }

    &__row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--k-space-8);
      padding-block: var(--k-space-6);
    }

    &__text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
  }
}
</style>
