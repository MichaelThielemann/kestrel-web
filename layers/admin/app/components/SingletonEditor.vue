<script setup lang="ts">

import type { EditorExpose } from '../utils/editor-expose'
import { useT } from '#kestrel-admin/composables/useT'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { usePresence } from '#kestrel-admin/composables/usePresence'
import { useActionDeps } from '../composables/useActionDeps'
import { useRedirectRuleHints } from '../composables/useRedirectRuleHints'
import { rowNotesKey } from '../utils/row-notes'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { findCollection } from '#kestrel-admin/utils/collections'
import { changesQuestion } from '../utils/questions'
import { redirectRuleList } from '../utils/redirect-rule-errors'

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
const { present } = usePresence({ collection: props.collection, root })

if (props.collection === 'redirects') {
  const { primary } = useContentLocales()
  const { schema } = useSchema()
  const field = computed(() => redirectRuleList(findCollection(schema.value, props.collection)?.fields))
  provide(rowNotesKey, useRedirectRuleHints(useActionDeps(), { field: () => field.value, rules: () => editorRef.value?.values[field.value ?? ''], primary: () => primary.value }))
}

defineExpose({ editor: editorRef })

useUnsavedGuard(() => editorRef.value?.dirty ?? false, () => changesQuestion(t, props.title), { written: true })

const framed = computed(() => (props.bar && props.collection !== 'redirects') || !!editorRef.value?.blocksField)
</script>

<template>
  <section ref="root" class="singleton" :class="{ 'singleton--stacked': collection === 'redirects', 'singleton--record': framed }">
    <KestrelAdminBar v-if="bar && (heading || editorRef?.canWrite !== false)" class="singleton__bar" :title="heading ? title : undefined">
      <template #default="{ primaryFirst }">
        <KestrelSingletonActions :editor="editorRef" :primary-first="primaryFirst" />
      </template>
    </KestrelAdminBar>
    <KestrelCollectionEditor
      id="single"
      ref="editorRef"
      :class="{ 'editor--record': framed }"
      :collection="collection"
      :form-id="EDITOR_FORM_ID"
      :locale-param="localeParam"
      :actions="false"
      :present="present"
      status-shown
    />
    <KestrelRedirectsAuto v-if="collection === 'redirects'" />
  </section>
</template>

<style lang="scss">
@use '../assets/scss/editor-frame';
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .singleton {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;

    &:not(.singleton--record) {
      gap: var(--k-space-6);
      @include mixins.focus-room;
    }

    &--record {
      @include editor-frame.record-view;
    }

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
  }
}
</style>
