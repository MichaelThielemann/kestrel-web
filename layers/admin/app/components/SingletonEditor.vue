<script setup lang="ts">

import type { EditorExpose } from '../utils/editor-expose'
import type { MenuItem } from './ui/Menu.vue'
import { useIsPhone } from '#kestrel-admin/composables/useIsPhone'
import { useT } from '#kestrel-admin/composables/useT'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'

defineProps<{ collection: string; title: string; localeParam?: string }>()

const { t } = useT()

const EDITOR_FORM_ID = 'singleton-editor'
const NO_CHANGES_ID = 'singleton-editor-no-changes'
const editorRef = ref<EditorExpose | null>(null)
const saving = computed(() => editorRef.value?.saving ?? false)
const canSave = computed(() => editorRef.value?.canSave ?? false)
const canWrite = computed(() => editorRef.value?.canWrite ?? false)
const isPhone = useIsPhone()

const historyItems = computed<MenuItem[]>(() => [
  { label: t('history.undo'), value: 'undo', disabled: saving.value || !editorRef.value?.canUndo },
  { label: t('history.redo'), value: 'redo', disabled: saving.value || !editorRef.value?.canRedo },
])

function onHistorySelect(value: string) {
  if (value === 'undo') editorRef.value?.undo()
  else if (value === 'redo') editorRef.value?.redo()
}

useUnsavedGuard(() => editorRef.value?.dirty ?? false, () => t('editor.discardConfirm'))
</script>

<template>
  <section class="singleton" :class="{ 'singleton--stacked': collection === 'redirects' }">
    <div class="singleton__head">
      <h2 class="singleton__title">{{ title }}</h2>
      <div class="singleton__actions">
        <KestrelUiActionMenu
          v-if="canWrite && isPhone"
          :items="historyItems"
          :label="t('editor.moreActions')"
          trigger-class="ui-button--icon ui-button--icon-sm"
          @select="onHistorySelect"
        ><KestrelUiIcon name="more-horizontal" :size="15" /></KestrelUiActionMenu>
        <KestrelEditHistoryButtons v-else-if="canWrite" :saving="saving" :can-undo="editorRef?.canUndo ?? false" :can-redo="editorRef?.canRedo ?? false" @undo="editorRef?.undo()" @redo="editorRef?.redo()" />
        <span v-if="canWrite" class="singleton__sep" aria-hidden="true" />
        <KestrelEditorStatus class="singleton__ampel" :dirty="editorRef?.dirty ?? false" :saving="saving" :workflow="editorRef?.workflow" :status="editorRef?.savedStatus" />
        <template v-if="canWrite">
          <KestrelUiButton
            type="submit"
            :form="EDITOR_FORM_ID"
            variant="primary"
            size="sm"
            icon="check"
            :loading="saving"
            :disabled="!canSave"
            :title="canSave ? undefined : t('editor.noChangesToSave')"
            :aria-describedby="canSave ? undefined : NO_CHANGES_ID"
          >{{ editorRef?.gone && editorRef.canRecreate ? t('editor.conflictRecreate') : t('common.save') }}</KestrelUiButton>
          <span :id="NO_CHANGES_ID" class="singleton__hint">{{ t('editor.noChangesToSave') }}</span>
        </template>
      </div>
    </div>
    <KestrelCollectionEditor
      id="single"
      ref="editorRef"
      :collection="collection"
      :form-id="EDITOR_FORM_ID"
      :locale-param="localeParam"
      :actions="false"
    />
    <KestrelRedirectsAuto v-if="collection === 'redirects'" />
  </section>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .singleton {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-6);
    flex: 1 1 auto;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    @include mixins.focus-room;

    > .editor {
      min-height: 16rem;
    }
    &--stacked > .editor {
      flex: 0 0 auto;
      min-height: 0;
    }

    &__head {
      flex: 0 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--k-space-6) var(--k-space-10);
    }
    &__title {
      font-size: var(--k-text-lg);
      line-height: var(--k-leading-lg);
      font-weight: var(--k-weight-bold);
    }
    &__actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--k-space-6);
    }
    &__sep {
      width: var(--k-line);
      height: 20px;
      margin-inline: var(--k-space-2);
      background: var(--k-border);
    }
    &__ampel {
      margin-inline-end: var(--k-space-4);
      white-space: nowrap;
    }
    &__hint {
      @include mixins.sr-only;
    }
  }
}
</style>
