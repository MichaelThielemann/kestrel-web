<script setup lang="ts">
import type { DisplayText } from '../utils/display-text'
import { useT } from '#kestrel-admin/composables/useT'

defineProps<{
  sourceLocale: string
  canConfirm: boolean
  canWrite: boolean
  dirty: boolean
  busy: boolean
  refusal: DisplayText
}>()
const emit = defineEmits<{ confirm: [] }>()
const { t } = useT()
</script>

<template>
  <KestrelUiAlert variant="warning" class="translation-stale-banner">
    <div class="translation-stale-banner__row">
      <p class="translation-stale-banner__text">{{ t(canWrite ? 'editor.translationStale' : 'editor.translationStaleReader', { locale: sourceLocale.toUpperCase() }) }}</p>
      <KestrelUiDisabledHint v-if="canConfirm" :reason="dirty ? t('editor.translationCurrentUnsaved') : undefined">
        <KestrelUiButton type="button" variant="secondary" size="sm" icon="check" :loading="busy" :disabled="dirty" @click="emit('confirm')">
          {{ t('editor.translationCurrent') }}
        </KestrelUiButton>
      </KestrelUiDisabledHint>
    </div>
    <KestrelUiMessageLines v-if="refusal" class="translation-stale-banner__refusal" :text="refusal" />
  </KestrelUiAlert>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .translation-stale-banner {
  &__row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--k-space-8);
  }

  &__text {
    flex: 1 1 14rem;
    margin: 0;
  }

  &__refusal {
    display: block;
    font-weight: var(--k-weight-medium);

    &:not(:first-child) {
      margin-block-start: var(--k-space-6);
    }
  }
}
</style>
