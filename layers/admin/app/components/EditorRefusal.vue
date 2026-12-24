<script setup lang="ts">
import type { LimitPlace } from '../composables/useEditFormValidation'
import { useT } from '#kestrel-admin/composables/useT'
import type { DisplayText } from '../utils/display-text'

defineProps<{
  places: readonly LimitPlace[]
  blocked: boolean
  error?: DisplayText
  tone?: 'error' | 'warning'
  jumps: boolean
  unread?: DisplayText
}>()
const emit = defineEmits<{ jump: [place: LimitPlace], reveal: [] }>()

const { t } = useT()

const reloadPage = () => reloadNuxtApp({ force: true })
</script>

<template>
  <KestrelEditorLimitNotice :places="places" :blocked="blocked" @jump="emit('jump', $event)" />
  <KestrelUiAlert v-if="error" :variant="tone ?? 'error'" class="editor__error">
    <KestrelUiMessageLines class="editor__error-text" :text="error" />
    <KestrelUiButton v-if="jumps" type="button" variant="secondary" size="sm" class="editor__error-action" @click="emit('reveal')">{{ t('editor.blocksJumpToFirst') }}</KestrelUiButton>
  </KestrelUiAlert>
  <KestrelUiAlert v-if="unread" variant="warning" class="editor__error">
    <KestrelUiMessageLines class="editor__error-text" :text="unread" />
    <KestrelUiButton type="button" variant="secondary" size="sm" class="editor__error-action" data-test="editor-reload-page" @click="reloadPage">{{ t('editor.reloadPage') }}</KestrelUiButton>
  </KestrelUiAlert>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .editor {
    &__error .ui-alert__body {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: var(--k-space-8);
    }
    &__error-text {
      flex: 1 1 14rem;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    &__error-action {
      margin-block: calc((var(--k-leading-md) - var(--k-h-control-sm)) / 2);
      max-width: 100%;
      white-space: normal;
      text-align: start;
    }
  }
}
</style>
