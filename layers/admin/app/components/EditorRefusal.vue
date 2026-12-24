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
    <template v-if="jumps" #actions><KestrelUiButton type="button" variant="secondary" size="sm" class="editor__error-action" @click="emit('reveal')">{{ t('editor.blocksJumpToFirst') }}</KestrelUiButton></template>
  </KestrelUiAlert>
  <KestrelUiAlert v-if="unread" variant="warning" class="editor__error">
    <KestrelUiMessageLines class="editor__error-text" :text="unread" />
    <template #actions><KestrelUiButton type="button" variant="secondary" size="sm" class="editor__error-action" data-test="editor-reload-page" @click="reloadPage">{{ t('editor.reloadPage') }}</KestrelUiButton></template>
  </KestrelUiAlert>
</template>

<style lang="scss">
@use '../assets/scss/scope' as *;

#{$root} {
  .editor {
    &__error-text {
      overflow-wrap: anywhere;
    }
    &__error-action {
      max-width: 100%;
      white-space: normal;
      text-align: start;
    }
  }
}
</style>
