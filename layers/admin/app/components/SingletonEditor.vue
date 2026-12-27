<script setup lang="ts">
import type { EditorExpose } from '../utils/editor-expose'
import { useT } from '#kestrel-admin/composables/useT'
import { useUnsavedGuard } from '#kestrel-admin/composables/useUnsavedGuard'
import { usePresence } from '#kestrel-admin/composables/usePresence'
import { useActionDeps } from '../composables/useActionDeps'
import { draftRules, useRedirectRuleHints } from '../composables/useRedirectRuleHints'
import { fieldCorrectionKey, redirectCorrection } from '../utils/field-correction'
import { withCorrectedRules } from '../utils/redirect-hints'
import { rowNotesKey } from '../utils/row-notes'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { findCollection } from '#kestrel-admin/utils/collections'
import { changesQuestion } from '../utils/questions'
import { redirectRuleList } from '../utils/redirect-rule-errors'

const props = withDefaults(
  defineProps<{
    collection: string
    title: string
    localeParam?: string
    heading?: boolean
    bar?: boolean
  }>(),
  { localeParam: undefined, heading: true, bar: true },
)

const { t, lang } = useT()

const EDITOR_FORM_ID = 'singleton-editor'
const editorRef = ref<EditorExpose | null>(null)
const saves = ref(0)
const root = ref<HTMLElement | null>(null)
const { present } = usePresence({ collection: props.collection, root })

if (props.collection === 'redirects') {
  const { primary } = useContentLocales()
  const { schema } = useSchema()
  const field = computed(() => redirectRuleList(findCollection(schema.value, props.collection)?.fields))
  const rules = () => editorRef.value?.values[field.value ?? '']
  const hints = useRedirectRuleHints(useActionDeps(), { field: () => field.value, rules, primary: () => primary.value })
  provide(
    rowNotesKey,
    computed(() =>
      field.value === undefined
        ? {}
        : {
            [field.value]: withCorrectedRules(
              t,
              lang.value,
              field.value,
              draftRules(rules()),
              editorRef.value?.corrected ?? null,
              hints.value[field.value] ?? {},
            ),
          },
    ),
  )
  provide(fieldCorrectionKey, redirectCorrection)
}

defineExpose({ editor: editorRef })

useUnsavedGuard(
  () => editorRef.value?.hasUnsavedInput() ?? false,
  () => changesQuestion(t, props.title, editorRef.value?.leaveText()),
  { written: true },
)
</script>

<template>
  <section ref="root" class="singleton" :class="{ 'singleton--stacked': collection === 'redirects' }">
    <KestrelAdminBar
      v-if="bar && (heading || editorRef?.canWrite !== false)"
      class="singleton__bar"
      :title="heading ? title : undefined"
    >
      <template #default="{ primaryFirst }">
        <KestrelSingletonActions :editor="editorRef" :primary-first="primaryFirst" />
      </template>
    </KestrelAdminBar>
    <KestrelCollectionEditor
      id="single"
      ref="editorRef"
      class="editor--record"
      :collection="collection"
      :form-id="EDITOR_FORM_ID"
      :locale-param="localeParam"
      :actions="false"
      :present="present"
      status-shown
      @saved="saves++"
    />
    <KestrelRedirectsAuto v-if="collection === 'redirects'" :rule-saves="saves" />
  </section>
</template>

<style lang="scss">
@use '../assets/scss/editor-frame';
@use '../assets/scss/scope' as *;

#{$root} {
  .singleton {
    @include editor-frame.record-view;
    flex: 1 1 auto;
    min-height: 0;

    &--stacked {
      overflow-y: auto;

      > .editor {
        flex: 0 0 auto;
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
