<script setup lang="ts">

import type { EditorExpose } from '../utils/editor-expose'
import { useT } from '#kestrel-admin/composables/useT'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'

defineProps<{ collection: string; title: string; localeParam?: string }>()

const { t } = useT()

const EDITOR_FORM_ID = 'singleton-editor'
const NO_CHANGES_ID = 'singleton-editor-no-changes'
const editorRef = ref<EditorExpose | null>(null)
const saving = computed(() => editorRef.value?.saving ?? false)
const canSave = computed(() => editorRef.value?.canSave ?? false)

useUnsavedGuard(() => editorRef.value?.dirty ?? false, () => t('editor.discardConfirm'))
</script>

<template>
  <section class="singleton" :class="{ 'singleton--stacked': collection === 'redirects' }">
    <div class="singleton__head">
      <h1 class="singleton__title">{{ title }}</h1>
      <div class="singleton__actions">
        <KestrelUiButton v-if="editorRef?.canWrite ?? false" type="button" variant="ghost" size="sm" icon="undo" :disabled="saving || !editorRef?.canUndo" :title="t('history.undo')" :aria-label="t('history.undo')" @click="editorRef?.undo()" />
        <KestrelUiButton v-if="editorRef?.canWrite ?? false" type="button" variant="ghost" size="sm" icon="redo" :disabled="saving || !editorRef?.canRedo" :title="t('history.redo')" :aria-label="t('history.redo')" @click="editorRef?.redo()" />
        <template v-if="editorRef?.canWrite ?? false">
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
          >{{ t('common.save') }}</KestrelUiButton>
          <span :id="NO_CHANGES_ID" class="singleton__hint">{{ t('editor.noChangesToSave') }}</span>
        </template>
        <KestrelEditorStatus class="singleton__ampel" :dirty="editorRef?.dirty ?? false" :saving="saving" :workflow="editorRef?.workflow" :status="editorRef?.savedStatus" />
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
    gap: var(--space-2);
    flex: 1 1 auto;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;

    > .editor {
      min-height: 16rem;
    }
    &--stacked > .editor {
      flex-shrink: 0;
    }

    &__head {
      flex: 0 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2) var(--space-4);
    }
    &__title {
      font-size: var(--text-xl);
      font-weight: var(--weight-bold);
    }
    &__actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    &__ampel {
      margin-inline-start: var(--space-1);
      padding-inline-start: var(--space-3);
      border-inline-start: 1px solid var(--color-border);
    }
    &__hint {
      @include mixins.sr-only;
    }
  }
}
</style>
