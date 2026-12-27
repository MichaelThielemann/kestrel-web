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
    {{
      t(canWrite ? 'editor.translationStale' : 'editor.translationStaleReader', { locale: sourceLocale.toUpperCase() })
    }}
    <KestrelUiMessageLines v-if="refusal" class="translation-stale-banner__refusal" :text="refusal" />
    <template v-if="canConfirm" #actions>
      <KestrelUiDisabledHint :reason="dirty ? t('editor.translationCurrentUnsaved') : undefined">
        <KestrelUiButton
          type="button"
          variant="secondary"
          size="sm"
          icon="check"
          :loading="busy"
          :disabled="dirty"
          @click="emit('confirm')"
        >
          {{ t('editor.translationCurrent') }}
        </KestrelUiButton>
      </KestrelUiDisabledHint>
    </template>
  </KestrelUiAlert>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} .translation-stale-banner {
  &__refusal {
    display: block;
    margin-block-start: var(--k-space-6);
    font-weight: var(--k-weight-medium);
  }
}
</style>
