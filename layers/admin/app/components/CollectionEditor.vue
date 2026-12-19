<script setup lang="ts">
import { apiErrorCode, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import type { ComputedRef, Ref } from 'vue'
import type { EditorExpose } from '../utils/editor-expose'
import { resolveCollectionEditor } from '../utils/editor-registry'
import { editorFormContextKey } from '../utils/editor-form-context'
import { PARENT_FIELD, pathPreviewKey, usePathPreview } from '../composables/usePathPreview'
import { boundaryCast } from '#kestrel/cast'
import '../utils/register-builtin-editors'
import { asFieldDef } from '#kestrel-admin/utils/edit-form'
import { recordTitle } from '#kestrel-admin/utils/record-title'
import { withStatusWords } from '#kestrel-admin/utils/workflow-status'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useEditForm } from '#kestrel-admin/composables/useEditForm'
import { useT } from '#kestrel-admin/composables/useT'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'
import { afterToastsPainted, revealAboveToasts } from '../utils/reveal-above-toasts'
import type { DisplayText } from '../utils/display-text'

type EditorExposeSource = {
  [K in keyof EditorExpose]-?: K extends 'values' ? EditorExpose[K]
    : EditorExpose[K] extends (...args: never[]) => unknown ? EditorExpose[K]
      : Ref<EditorExpose[K]> | ComputedRef<EditorExpose[K]>
}

const props = withDefaults(

  defineProps<{ collection: string; id: string; localeParam?: string; actions?: boolean; formId?: string }>(),
  { actions: true },
)
const emit = defineEmits<{ saved: [record: unknown]; cancel: []; missing: [] }>()

const { t } = useT()
const f = useEditForm({ collection: props.collection, id: props.id, locale: props.localeParam })

const {
  formError, formErrorTone, formErrorId, sessionNotice, saving, submit, dirty, canSave, canWrite, partialRead, editorType, workflow, savedStatus, savedValues, undo, redo, canUndo, canRedo, deliveryEnabled, hasDelivery, delivery, deliveryLoading, deliveryWait,
  locale, showCopyTranslation, copySourceLocales, copySourceDefault, blockErrors, revealError, revealMoves, draftOffer, restoreDraft, discardDraft,
  conflict, storedChange,
} = f

const noChangesId = useId()

const lastWarning = ref<DisplayText>('')
watch(formError, (text) => {
  if (text && formErrorTone.value === 'warning') lastWarning.value = text
})
const heldNotice = computed(() => (!formError.value && saving.value && conflict.value !== null ? lastWarning.value : ''))
const fieldValues = readonly(f.values)

const { primary: primaryLocale } = useContentLocales()

const renderable = computed(() =>
  Object.fromEntries(Object.entries(f.renderableFields.value).map(([name, field]) => [name, asFieldDef(withStatusWords(name, field, workflow.value, t))])),
)

const conflictFields = computed(() =>
  Object.fromEntries(Object.entries(f.fields.value).map(([name, field]) => [name, withStatusWords(name, field, workflow.value, t)])),
)

const heading = computed(() => recordTitle(renderable.value, f.values))

const pageFieldsBindings = computed(() => ({
  translatable: f.translatable.value, collection: props.collection, id: props.id, mode: f.mode.value,
  locale: f.locale.value, fields: renderable.value, fieldLayout: f.fieldLayout.value,
  seoLocalized: f.fields.value.seo?.localized === true,
  values: fieldValues, errors: f.errors, rowErrors: f.rowErrors, disabled: f.saving.value || !canWrite.value, translations: f.translations.value,
}))

const pageFieldsHandlers = { update: f.setField }

const status = computed(() => {
  const field = workflow.value?.field
  return field ? boundaryCast<string | undefined>(f.values[field], 'json') ?? '' : ''
})
const slug = computed(() => boundaryCast<string | undefined>(f.values.slug, 'json') ?? '')
const fieldKeys = computed(() => Object.keys(f.fields.value))

const pathPreview = usePathPreview(useActionDeps(), {
  collection: props.collection,
  id: props.id,
  locale: () => f.locale.value,
  slug: () => slug.value,
  parent: () => (PARENT_FIELD in f.fields.value ? (typeof f.values[PARENT_FIELD] === 'string' && f.values[PARENT_FIELD] !== '' ? f.values[PARENT_FIELD] : null) : undefined),
  live: () => workflow.value !== undefined && status.value === workflow.value.live,
})
provide(pathPreviewKey, pathPreview)

provide(viewOnlyKey, computed(() => !canWrite.value))

provide(editorFormContextKey, {
  values: fieldValues, valuesRevision: f.valuesRevision, errors: f.errors, errorReasons: f.errorReasons, blockErrors: f.blockErrors, following: f.following, formError: f.formError, setField: f.setField, fields: f.fields, locale: f.locale,
  saving: f.saving, baselineGeneration: f.baselineGeneration, canWrite, mode: f.mode, translatable: f.translatable, blocksField: f.blocksField,
  blocksAllowed: ref<string[] | undefined>(undefined), renderable, undo: f.undo, redo: f.redo,
  pageFieldsBindings, pageFieldsHandlers,
  registerRevealError: f.registerRevealError,
  markInvalid: f.markInvalid,
  invalidLabels: f.invalidLabels,
  keptBlocks: f.keptBlocks,
})

defineExpose({
  dirty, canSave, canWrite, saving, undo, redo, canUndo, canRedo, workflow, status, savedStatus, savedValues, setStatus,
  recordTitle: heading,
  missingTranslation: f.missingTranslation, primaryTitle: f.primaryTitle, primaryLocale,
  locale: f.locale, translations: f.translations,
  deliveryEnabled, hasDelivery, delivery, deliveryLoading, deliveryWait, slug,
  values: fieldValues,
  fieldKeys,
  blocksField: f.blocksField,
  reload: f.reload,
  expectedUpdatedAt: f.expectedUpdatedAt,
  checkFreshness: f.checkFreshness,
  gone: f.gone,
  canRecreate: f.canRecreate,
  formId: toRef(props, 'formId'),
} satisfies EditorExposeSource)

const missing = ref(false)
await f.ready.catch((e: unknown) => {
  if (apiErrorStatus(e) !== 404 && apiErrorCode(e) !== 'NOT_FOUND') throw e
  missing.value = true
  emit('missing')
})

const bodyComponent = computed(() => resolveCollectionEditor(editorType.value))

const formEl = ref<HTMLFormElement | null>(null)

async function focusFirstInvalid() {
  await nextTick()
  const target = formEl.value?.querySelector<HTMLElement>('[aria-invalid="true"]:not([data-block-id])')
  if (!target) {
    const notice = formEl.value?.querySelector<HTMLElement>('.editor__notices [role="alert"]')
    if (notice && typeof notice.scrollIntoView === 'function') notice.scrollIntoView({ block: 'nearest' })
    return
  }
  target.focus({ preventScroll: true })
  afterToastsPainted(() => void revealAboveToasts(target))
}

async function onSave() {
  if (!canSave.value || saving.value) return
  const r = await submit()
  if (r.ok) emit('saved', r.record)
  else await focusFirstInvalid()
}

async function setStatus(next: string) {
  const r = await f.setStatus(next)
  if (r.ok) emit('saved', r.record)
  else await focusFirstInvalid()
}

async function onResolveConflict(mine: string[], mineBlocks: string[]) {
  const r = await f.resolveOverlap(mine, mineBlocks)
  if (r.ok) emit('saved', r.record)
  else await focusFirstInvalid()
}

async function onSaveMine() {
  const r = await f.saveMine()
  if (r.ok) emit('saved', r.record)
  else await focusFirstInvalid()
}

async function onRecreate() {
  const r = await f.recreate()
  if (r.ok) emit('saved', r.record)
  else await focusFirstInvalid()
}

async function onCopyTranslation(source: string) {
  const confirmed = !dirty.value || confirm(t('editor.copyOverwriteConfirm', { locale: source.toUpperCase() }))
  if (confirmed) await f.copyTranslation(source, confirmed)
}

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (dirty.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}
onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onUnmounted(() => window.removeEventListener('beforeunload', onBeforeUnload))
</script>

<template>

  <form v-if="!missing" :id="formId" ref="formEl" class="editor" novalidate @submit.prevent="onSave">
    <div class="editor__notices">
      <KestrelUiAlert v-if="heldNotice" variant="warning"><KestrelUiMessageLines :text="heldNotice" /></KestrelUiAlert>
      <KestrelUiAlert v-else-if="formError && formErrorTone === 'warning'" variant="warning"><KestrelUiMessageLines :text="formError" /></KestrelUiAlert>
      <KestrelUiAlert v-else-if="formError" variant="error" class="editor__error">
        <KestrelUiMessageLines class="editor__error-text" :text="formError" />
        <span v-if="formErrorId" class="editor__error-id"><KestrelErrorIdCopy :id="formErrorId" variant="ghost" size="sm" /></span>
        <KestrelUiButton v-if="blockErrors.size && revealMoves" type="button" variant="secondary" size="sm" class="editor__error-action" @click="revealError">{{ t('editor.blocksJumpToFirst') }}</KestrelUiButton>
      </KestrelUiAlert>
      <KestrelUiAlert v-if="!canWrite" class="editor__view-only">{{ t(partialRead ? 'editor.viewOnlyPartial' : 'editor.viewOnly') }}</KestrelUiAlert>
      <KestrelSessionExpiredNotice v-if="sessionNotice" class="editor__session" :text="t('editor.sessionExpiredHelp')" />
      <KestrelEditorStoredChange v-if="storedChange && canWrite" :change="storedChange" @reload="f.reloadStored" @dismiss="f.dismissStoredChange" />
      <KestrelEditorDraftOffer v-if="draftOffer && canWrite" :stale="draftOffer.stale" :saved-at="draftOffer.savedAt" :disabled="saving" @restore="restoreDraft" @discard="discardDraft" />
      <KestrelTranslationCopyBanner
        v-if="showCopyTranslation && canWrite"
        :locale="locale"
        :sources="copySourceLocales"
        :default-source="copySourceDefault"
        @copy="onCopyTranslation"
      />
    </div>

    <component :is="bodyComponent" v-if="bodyComponent" />
    <KestrelEditorUnsupported v-else :editor="editorType" />

    <div v-if="actions" class="editor__actions">
      <KestrelUiDisabledHint :reason="canSave ? undefined : t('editor.noChangesToSave')">
        <KestrelUiButton
          type="submit"
          variant="primary"
          icon="check"
          :loading="saving"
          :disabled="!canSave"
          :aria-describedby="canSave ? undefined : noChangesId"
        >{{ t('common.save') }}</KestrelUiButton>
      </KestrelUiDisabledHint>
      <KestrelUiButton type="button" variant="secondary" icon="x" :disabled="saving" @click="emit('cancel')">{{ t('common.cancel') }}</KestrelUiButton>
      <span :id="noChangesId" class="editor__hint">{{ t('editor.noChangesToSave') }}</span>
    </div>
    <KestrelEditorConflictDialog
      v-if="conflict"
      :conflict="conflict"
      :fields="conflictFields"
      :values="fieldValues"
      :blocks-field="f.blocksField.value"
      :busy="saving"
      :can-recreate="f.canRecreate.value"
      :has-revisions="f.hasRevisions.value"
      @resolve="onResolveConflict"
      @take-stored="f.takeStored"
      @save-mine="onSaveMine"
      @recreate="onRecreate"
      @close="f.dismissConflict"
    />
  </form>
</template>

<style lang="scss">
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .editor {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-16);
    flex: 1 1 auto;
    min-height: 0;

    &__notices {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
      scroll-margin-block-start: var(--k-space-8);

      > * {
        scroll-margin-block-start: var(--k-space-8);
      }

      &:empty {
        display: none;
      }
    }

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
    &__error-action,
    &__error-id {
      margin-block: calc((var(--k-leading-md) - var(--k-h-control-sm)) / 2);
    }
    &__error-id {
      display: inline-flex;
    }
    &__error-action {
      max-width: 100%;
      white-space: normal;
      text-align: start;
    }
    &__actions {
      display: flex;
      gap: var(--k-space-8);
    }
    &__hint {
      @include mixins.sr-only;
    }
  }
}
</style>
