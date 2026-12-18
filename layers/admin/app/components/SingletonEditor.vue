<script setup lang="ts">

import type { EditorExpose } from '../utils/editor-expose'
import { useT } from '#kestrel-admin/composables/useT'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'

withDefaults(defineProps<{
  collection: string
  title: string
  localeParam?: string
  heading?: boolean
  actionsTo?: string
}>(), { localeParam: undefined, heading: true, actionsTo: undefined })

const { t } = useT()

const EDITOR_FORM_ID = 'singleton-editor'
const editorRef = ref<EditorExpose | null>(null)

useUnsavedGuard(() => editorRef.value?.dirty ?? false, () => t('editor.discardConfirm'))
</script>

<template>
  <section class="singleton" :class="{ 'singleton--stacked': collection === 'redirects' }">
    <KestrelAdminBar v-if="!actionsTo" class="singleton__bar" :title="heading ? title : undefined">
      <KestrelSingletonActions :editor="editorRef" :form-id="EDITOR_FORM_ID" />
    </KestrelAdminBar>
    <Teleport v-else defer :to="actionsTo">
      <KestrelSingletonActions :editor="editorRef" :form-id="EDITOR_FORM_ID" />
    </Teleport>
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

    &__bar {
      position: sticky;
      top: 0;
      z-index: 1;

      @media (max-width: 40rem) {
        flex-wrap: wrap;
        height: auto;
        min-height: var(--k-h-bar);
        padding-block: var(--k-space-6);

        .admin-bar__actions {
          flex-wrap: wrap;
          row-gap: var(--k-space-6);
        }
      }
    }
  }
}
</style>
