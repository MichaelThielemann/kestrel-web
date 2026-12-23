<script setup lang="ts">

import type { EditorExpose } from '../utils/editor-expose'
import { useT } from '#kestrel-admin/composables/useT'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { usePresence } from '#kestrel-admin/composables/usePresence'
import { useActionDeps } from '../composables/useActionDeps'
import { useRedirectRuleHints } from '../composables/useRedirectRuleHints'
import { rowNotesKey } from '../utils/row-notes'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'

const props = withDefaults(defineProps<{
  collection: string
  title: string
  localeParam?: string
  heading?: boolean
  bar?: boolean
}>(), { localeParam: undefined, heading: true, bar: true })

const { t } = useT()

const EDITOR_FORM_ID = 'singleton-editor'
const editorRef = ref<EditorExpose | null>(null)
const root = ref<HTMLElement | null>(null)
const { present, enabled: presenceEnabled } = usePresence({ collection: props.collection, root })

if (props.collection === 'redirects') {
  const { primary } = useContentLocales()
  provide(rowNotesKey, useRedirectRuleHints(useActionDeps(), () => editorRef.value?.values.rules, () => primary.value))
}

defineExpose({ editor: editorRef, present, presenceEnabled })

useUnsavedGuard(() => editorRef.value?.dirty ?? false, () => t('editor.discardConfirm'))
</script>

<template>
  <section ref="root" class="singleton" :class="{ 'singleton--stacked': collection === 'redirects' }">
    <KestrelAdminBar v-if="bar && (heading || editorRef?.canWrite !== false)" class="singleton__bar" :class="{ 'singleton__bar--presence': presenceEnabled }" :title="heading ? title : undefined">
      <template #default="{ primaryFirst }">
        <KestrelSingletonActions :editor="editorRef" :present="present" :presence-enabled="presenceEnabled" :primary-first="primaryFirst" />
      </template>
    </KestrelAdminBar>
    <KestrelCollectionEditor
      id="single"
      ref="editorRef"
      :collection="collection"
      :form-id="EDITOR_FORM_ID"
      :locale-param="localeParam"
      :actions="false"
      status-shown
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
    &--stacked {
      gap: 0;

      > .editor {
        flex: 0 0 auto;
        min-height: 0;
        padding-block-end: var(--k-space-12);
      }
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
    &__bar > .admin-bar__actions {
      flex-shrink: 100000;
      min-width: min-content;
    }
    &__bar--presence > .admin-bar__actions {
      @media (max-width: 40rem) {
        flex: 1 0 100%;
        justify-content: flex-end;
      }
      @media (max-width: 23.7rem) {
        align-content: flex-start;
        min-block-size: calc(2 * var(--k-h-control) + var(--k-space-6));
      }
    }
  }
}
</style>
