<script setup lang="ts">
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{ text: string }>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiAlert variant="info" class="translation-source-failed">
    <div class="translation-source-failed__body">
      <KestrelUiMessageLines :text="text" class="translation-source-failed__text" />
      <KestrelUiButton type="button" variant="secondary" size="sm" icon="rotate-cw" @click="emit('retry')">{{ t('editor.translationSourceRetry') }}</KestrelUiButton>
    </div>
  </KestrelUiAlert>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .translation-source-failed {
  &__body {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--k-space-8);
  }

  &__text {
    flex: 1 1 14rem;
    margin: 0;
  }
}
</style>
