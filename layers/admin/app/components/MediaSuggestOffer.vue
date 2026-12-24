<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ field: string; text: string }>()
const emit = defineEmits<{ accept: []; dismiss: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiAlert variant="info" live="off" class="media-offer" role="group" :aria-label="t('mediaSuggest.offerLabel', { field })" data-test="suggest-offer">
    <template #title>{{ t('mediaSuggest.offerTitle') }}</template>
    <p class="media-offer__text">{{ text }}</p>
    <div class="media-offer__actions">
      <KestrelUiButton size="sm" variant="primary" data-test="suggest-accept" :aria-label="t('mediaSuggest.acceptLabel', { field })" @click="emit('accept')">{{ t('mediaSuggest.accept') }}</KestrelUiButton>
      <KestrelUiButton size="sm" data-test="suggest-dismiss" @click="emit('dismiss')">{{ t('mediaSuggest.dismiss') }}</KestrelUiButton>
    </div>
  </KestrelUiAlert>
</template>

<style lang="scss" scoped>
.media-offer__text { margin: 0 0 var(--k-space-6); font-size: var(--k-text-md); line-height: var(--k-leading-md); overflow-wrap: anywhere; }
.media-offer__actions { display: flex; flex-wrap: wrap; gap: var(--k-space-6); }
</style>
