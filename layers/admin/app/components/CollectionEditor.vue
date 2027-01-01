<script setup lang="ts">
import { addressFieldOf } from '../utils/address-field'
import { saveButtonState, saveButtonWords } from '../utils/save-button-state'
import { refusalExits } from '../utils/refusal-exits'
import { versionHiddenText } from '../utils/api-failure'
import { apiErrorCode, apiErrorStatus } from '#kestrel-core/app/utils/api-error'
import { rowMemoryKey } from '../utils/row-memory'
import type { ComputedRef, Ref } from 'vue'
import type { EditorExpose } from '../utils/editor-expose'
import { resolveCollectionEditor } from '../utils/editor-registry'
import { editorFormContextKey, recordAddress } from '../utils/editor-form-context'
import { savedAddress, useDeliveredRedirect } from '../composables/useDeliveredRedirect'
import { PARENT_FIELD, SLUG_FIELD, pathPreviewKey, usePathPreview } from '../composables/usePathPreview'
import { boundaryCast } from '#kestrel/cast'
import '../utils/register-builtin-editors'
import { asFieldDef, startPageAt } from '#kestrel-admin/utils/edit-form'
import { recordTitle } from '#kestrel-admin/utils/record-title'
import { withStatusWords } from '#kestrel-admin/utils/workflow-status'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useEditForm } from '#kestrel-admin/composables/useEditForm'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useTranslationSource } from '#kestrel-admin/composables/useTranslationSource'
import { useTranslationCurrent } from '#kestrel-admin/composables/useTranslationCurrent'
import { useCapabilities } from '#kestrel-admin/composables/useCapabilities'
import { findCollection, startPageOf } from '#kestrel-admin/utils/collections'
import { stateLabel } from '../utils/workflow-transitions'
import { useT } from '#kestrel-admin/composables/useT'
import { viewOnlyKey } from '#kestrel-admin/composables/useViewOnly'
import { useEditorNotices } from '../composables/useEditorNotices'
import { useFieldLeave } from '../composables/useFieldLeave'
import { useFocusAfterQuestion } from '../composables/useFocusAfterQuestion'
import type { DisplayText } from '../utils/display-text'
import { useRenderRights } from '../composables/useRenderRights'
import { failedBlockTexts, repairStep, unmarkedFailures } from '../utils/render-failure'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { useEditorWrites } from '../composables/useEditorWrites'
import { copyQuestion } from '../utils/questions'

type EditorExposeSource = {
  [K in keyof EditorExpose]-?: K extends 'values'
    ? EditorExpose[K]
    : NonNullable<EditorExpose[K]> extends (...args: never[]) => unknown
      ? EditorExpose[K]
      : Ref<EditorExpose[K]> | ComputedRef<EditorExpose[K]>
}

const props = withDefaults(
  defineProps<{
    collection: string
    id: string
    localeParam?: string
    actions?: boolean
    formId?: string
    statusShown?: boolean
    present?: readonly string[]
  }>(),
  { actions: true, present: () => [] },
)
const emit = defineEmits<{ saved: [record: unknown]; cancel: []; missing: [] }>()

const { t, lang } = useT()
const f = useEditForm({
  collection: props.collection,
  id: props.id,
  locale: props.localeParam,
  statusShown: props.statusShown,
})

const {
  formError,
  formErrorTone,
  unreadView,
  sessionNotice,
  saving,
  dirty,
  canSave,
  canWrite,
  partialRead,
  versionLocked,
  editorType,
  workflow,
  savedStatus,
  savedValues,
  undo,
  redo,
  canUndo,
  canRedo,
  deliveryEnabled,
  hasDelivery,
  delivery,
  deliveryLoading,
  deliveryFailure,
  deliveryWait,
  locale,
  showCopyTranslation,
  copySourceLocales,
  copySourceDefault,
  blockErrors,
  revealError,
  revealMoves,
  draftOffer,
  restoreDraft,
  discardDraft,
  conflict,
  storedChange,
  limitPlaces,
  limitBlocked,
  markedPointers,
} = f

const formId = props.formId ?? useId()
const { marking, refusal, confirmCurrent } = useTranslationCurrent({
  collection: props.collection,
  id: props.id,
  locale: f.locale,
  stale: f.currentStale,
  expectedUpdatedAt: f.pageUpdatedAt,
  checkFreshness: f.checkFreshness,
  applyState: f.applyState,
})
const viewOnly = computed<DisplayText>(() =>
  versionLocked.value
    ? versionHiddenText(t, t('editor.viewOnlyLead'))
    : t(partialRead.value ? 'editor.viewOnlyPartial' : 'editor.viewOnly'),
)
const capabilities = useCapabilities()
const canConfirmCurrent = computed(
  () => canWrite.value && capabilities.hasVerb(props.collection, 'markTranslationCurrent'),
)

const lastWarning = ref<DisplayText>('')
watch(formError, (text) => {
  if (text && formErrorTone.value === 'warning') lastWarning.value = text
})
const heldNotice = computed(() =>
  !formError.value && saving.value && conflict.value !== null ? lastWarning.value : '',
)
const fieldValues = readonly(f.values)

const { primary: primaryLocale } = useContentLocales()
const { schema } = useSchema()
const startPage = computed(() => startPageOf(schema.value, props.collection))
const { translationSource, copyFromSource } = useTranslationSource({
  source: f.source,
  primaryLocale,
  fields: f.fields,
  startPage: () => startPage.value,
  setField: f.setField,
})

const renderable = computed(() =>
  Object.fromEntries(
    Object.entries(f.renderableFields.value).map(([name, field]) => [
      name,
      asFieldDef(withStatusWords(name, field, workflow.value, t)),
    ]),
  ),
)

const conflictFields = computed(() =>
  Object.fromEntries(
    Object.entries(f.fields.value).map(([name, field]) => [name, withStatusWords(name, field, workflow.value, t)]),
  ),
)

const statusWord = (value: string | undefined): string | undefined => {
  const collection = findCollection(schema.value, props.collection)
  return value === undefined || !collection ? undefined : stateLabel(collection, value, t, lang.value)
}

const offlineStateWord = computed(() =>
  savedStatus.value === workflow.value?.draft ? undefined : statusWord(savedStatus.value),
)

const heading = computed(() => recordTitle(renderable.value, f.values))

const pageFieldsBindings = computed(() => ({
  translatable: f.translatable.value,
  collection: props.collection,
  id: props.id,
  mode: f.mode.value,
  locale: f.locale.value,
  fields: renderable.value,
  fieldLayout: f.fieldLayout.value,
  seoLocalized: f.fields.value.seo?.localized === true,
  values: fieldValues,
  errors: f.errors,
  gaps: f.gaps.value,
  rowErrors: f.rowErrors,
  rowGaps: f.quiet.value.rows,
  disabled: f.locked.value || !canWrite.value,
  stored: f.stored.value,
  stale: f.staleByLocale.value,
}))

const pageFieldsHandlers = { update: f.setField }

const status = computed(() => {
  const field = workflow.value?.field
  return field ? (boundaryCast<string | undefined>(f.values[field], 'json') ?? '') : ''
})
const slug = computed(() => boundaryCast<string | undefined>(f.values.slug, 'json') ?? '')
const fieldKeys = computed(() => Object.keys(f.fields.value))

const parentChoice = () =>
  PARENT_FIELD in f.fields.value
    ? typeof f.values[PARENT_FIELD] === 'string' && f.values[PARENT_FIELD] !== ''
      ? f.values[PARENT_FIELD]
      : null
    : undefined
const previewSlug = () => {
  const home = startPageAt(startPage.value, f.values)
  return slug.value.trim() || (home?.field === SLUG_FIELD ? home.slug : '')
}

const pathPreview = usePathPreview(useActionDeps(), {
  collection: props.collection,
  id: props.id,
  locale: () => f.locale.value,
  slug: previewSlug,
  parent: parentChoice,
  live: () => workflow.value !== undefined && status.value === workflow.value.live,
})
provide(pathPreviewKey, pathPreview)
provide(rowMemoryKey, f.rowMemory)

provide(
  viewOnlyKey,
  computed(() => !canWrite.value),
)

const deliveryEntry = computed(() => delivery.value?.find((entry) => entry.locale === f.locale.value) ?? null)
const failedEntry = computed(() =>
  deliveryWait.value === 'pending' || deliveryEntry.value?.state === 'draft' ? null : deliveryEntry.value,
)
const renderRights = useRenderRights(() => ({
  collection: props.collection,
  id: props.id,
  step: repairStep({ canWrite: canWrite.value, savesCopy: f.writesWorkingCopy.value, copy: f.workingCopy.value }),
}))

const saveButton = computed(() => ({
  ...saveButtonState({
    saving: saving.value,
    dirty: dirty.value,
    canSave: canSave.value,
    neverSaved: props.id === 'new',
    notStored: f.notStored.value,
    gone: f.gone.value,
  }),
  ...saveButtonWords(t, { gone: f.gone.value, canRecreate: f.canRecreate.value, intoCopy: f.writesWorkingCopy.value }),
}))
const { onRefusedSave, leaveForRefusal } = refusalExits()

provide(editorFormContextKey, {
  values: fieldValues,
  valuesRevision: f.valuesRevision,
  errors: f.errors,
  errorReasons: f.errorReasons,
  blockErrors: f.blockErrors,
  blockGaps: computed(() => f.quiet.value.blocks),
  following: f.following,
  formError: f.formError,
  setField: f.setField,
  ownStep: f.ownStep,
  fields: f.fields,
  locale: f.locale,
  saving: f.locked,
  baselineGeneration: f.baselineGeneration,
  canWrite,
  mode: f.mode,
  translatable: f.translatable,
  blocksField: f.blocksField,
  renderable,
  startPage,
  pristine: computed(() => props.id === 'new' && f.addressUntouched.value),
  undo: f.undo,
  redo: f.redo,
  restores: f.restores,
  pageFieldsBindings,
  pageFieldsHandlers,
  registerRevealError: f.registerRevealError,
  markInvalid: f.markInvalid,
  kept: f.kept,
  uploads: f.uploads,
  localeHref: (
    (router) => (locale: string) =>
      router.resolve(recordAddress(props.collection, props.id, f.mode.value, locale)).href
  )(useRouter()),
  limitBlocks: f.limitBlocks,
  revealBlock: f.revealLimitBlock,
  writtenKeys: f.writtenKeys,
  keepsMissing: f.keepsMissing,
  strays: f.strays,
  missing: f.missing,
  strayTitle: f.strayTitle,
  strayCopyName: f.strayCopyName,
  refusedGone: f.refusedGone,
  cleaned: f.cleaned,
  removeStray: f.removeStray,
  placeSchema: f.placeSchema,
  blockReveal: f.blockReveal,
  failedBlocks: computed(() => failedBlockTexts(t, failedEntry.value, renderRights.value)),
  unmarkedFailures: computed(() => unmarkedFailures(failedEntry.value)),
  followRetry: f.followRetry,
  removedFrom: f.removedFrom,
  blockAdded: f.blockAdded,
  onRefusedSave,
  keptBlocks: f.keptBlocks,
  saveState: computed(() => ({
    ...saveButton.value,
    behind: f.behind.value,
    savedAt: f.expectedUpdatedAt.value,
    formId,
  })),
  translationSource,
  copyFromSource,
  emptyTranslation: f.emptyTranslation,
})

const ask = useConfirmQuestion()
const { onSave, saveBeforeStep, setStatus, applyWorkingCopy, onResolveConflict, onSaveMine, onRecreate } =
  useEditorWrites({
    form: f,
    id: props.id,
    ask,
    saved: (record) => emit('saved', record),
    leaveForRefusal,
    focusFirstInvalid: () => focusFirstInvalid(),
  })

defineExpose({
  dirty,
  hasUnsavedInput: f.hasUnsavedInput,
  leaveText: f.leaveText,
  canSave,
  canWrite,
  saving,
  undo,
  redo,
  canUndo,
  canRedo,
  workflow,
  status,
  savedStatus,
  savedValues,
  corrected: f.corrected,
  setStatus,
  save: onSave,
  saveBeforeStep,
  recordTitle: heading,
  missingTranslation: f.missingTranslation,
  primaryTitle: f.primaryTitle,
  primaryLocale,
  locale: f.locale,
  translations: f.translations,
  stored: f.stored,
  deliveryEnabled,
  hasDelivery,
  delivery,
  deliveryLoading,
  deliveryFailure,
  recheckDelivery: f.recheckDelivery,
  deliveryWait,
  slug,
  redirected: useDeliveredRedirect(
    useActionDeps(),
    () => deliveryEntry.value,
    () => savedAddress(props.collection, props.id, f.locale.value, savedValues.value, fieldKeys.value),
  ),
  values: fieldValues,
  fieldKeys,
  blocksField: f.blocksField,
  showBlock: f.showBlock,
  addressField: computed(() => addressFieldOf(f.fields.value, f.values, canWrite.value)),
  showPlace: (pointer: string) => leadTo(pointer),
  followRetry: f.followRetry,
  runningUploads: f.uploads.running,
  sayUploadsLeft: f.uploads.sayLeft,
  reload: f.reload,
  replacing: f.uploads.replacing,
  snapshotDelivery: f.snapshotDelivery,
  followDelivery: f.followDelivery,
  followReload: f.followReload,
  workflowSync: f.workflowSync,
  expectedUpdatedAt: f.expectedUpdatedAt,
  checkFreshness: f.checkFreshness,
  gone: f.gone,
  notStored: f.notStored,
  behind: f.behind,
  canRecreate: f.canRecreate,
  formId: toRef(props, 'formId'),
  workingCopy: f.workingCopy,
  applyWorkingCopy,
  askDiscardWorkingCopy: f.askDiscardWorkingCopy,
  loadSnapshot: f.loadSnapshot,
  sync: f.sync,
  holdSaves: f.holdSaves,
  leavesLive: f.leavesLive,
  takeRefusal: f.takeRefusal,
  currentVersion: f.currentVersion,
  stepping: f.stepping,
  pageUpdatedAt: f.pageUpdatedAt,
  writesWorkingCopy: f.writesWorkingCopy,
} satisfies EditorExposeSource)

const missing = ref(false)
await f.ready.catch((e: unknown) => {
  if (apiErrorStatus(e) !== 404 && apiErrorCode(e) !== 'NOT_FOUND') throw e
  missing.value = true
  emit('missing')
})

const bodyComponent = computed(() => resolveCollectionEditor(editorType.value))

const { formEl, showLimit, leadTo, focusFirstInvalid } = useEditorNotices({
  places: limitPlaces,
  blocked: () => f.goneBlocks.value.length > 0,
  revealBlock: f.revealLimitBlock,
  form: () => ({ blocksField: f.blocksField.value, values: f.values }),
  notice: () => formError.value,
})
f.uploads.onReveal(leadTo)
useFocusAfterQuestion(
  () => !!(conflict.value || f.copyLoad.conflict.value),
  () => saving.value,
)

const onFocusOut = useFieldLeave(formEl, ({ name, blockId }) => f.leaveField(name, blockId))

async function onCopyTranslation(source: string) {
  await f.copyTranslation(
    source,
    async () => !f.hasUnsavedInput() || (await ask(copyQuestion(t, source.toUpperCase()))),
  )
}
</script>

<template>
  <div v-if="f.unjudgeable.value" class="editor">
    <div class="editor__notices">
      <KestrelUiAlert variant="error">
        <KestrelUiMessageLines
          :text="{ message: t('editor.patternEngine.failed'), fix: t('editor.patternEngine.fix') }"
        />
      </KestrelUiAlert>
    </div>
  </div>
  <form
    v-else-if="!missing"
    :id="formId"
    ref="formEl"
    class="editor"
    novalidate
    @submit.prevent="onSave"
    @focusout="onFocusOut"
  >
    <div class="editor__notices">
      <div class="editor__refusals">
        <KestrelEditorRefusal
          :places="canWrite ? limitPlaces : []"
          :blocked="limitBlocked"
          :error="heldNotice || formError"
          :tone="heldNotice ? 'warning' : formErrorTone"
          :unread="unreadView"
          :marked="markedPointers"
          :jumps="blockErrors.size > 0 && revealMoves"
          :corrected="f.corrected.value?.notice"
          @jump="showLimit"
          @lead="leadTo"
          @reveal="revealError"
          @dismiss-corrected="f.corrected.value = null"
        />
      </div>
      <div class="editor__rest">
        <KestrelPresenceNotice :names="present" />
        <KestrelEditorWorkingCopyNotice
          :state="f.workingCopy.value"
          :can-write="canWrite"
          :state-word="offlineStateWord"
          @load="f.copyLoad.load"
          @discard="f.askDiscardWorkingCopy"
        />
        <KestrelUiAlert v-if="!canWrite" class="editor__view-only"
          ><KestrelUiMessageLines :text="viewOnly"
        /></KestrelUiAlert>
        <KestrelSessionExpiredNotice v-if="sessionNotice" class="editor__session" />
        <KestrelEditorStoredChange
          v-if="storedChange && canWrite && !refusal"
          :change="storedChange"
          :dirty="dirty"
          :status-word="statusWord(storedChange.status)"
          @reload="f.reloadStored"
          @dismiss="f.dismissStoredChange"
        />
        <KestrelEditorDraftOffer
          v-if="draftOffer && canWrite"
          :stale="draftOffer.stale"
          :saved-at="draftOffer.savedAt"
          :disabled="saving"
          @restore="restoreDraft"
          @discard="discardDraft"
        />
        <KestrelTranslationSourceFailed
          v-if="f.sourceFailure.value"
          :text="f.sourceFailure.value"
          @retry="f.retrySource"
        />
        <KestrelTranslationStaleBanner
          v-if="f.currentStale.value"
          :source-locale="primaryLocale"
          :can-confirm="canConfirmCurrent"
          :can-write="canWrite"
          :dirty="dirty"
          :busy="marking"
          :refusal="refusal"
          @confirm="confirmCurrent"
        />
        <KestrelTranslationCopyBanner
          v-if="showCopyTranslation && canWrite"
          :locale="locale"
          :sources="copySourceLocales"
          :default-source="copySourceDefault"
          @copy="onCopyTranslation"
        />
      </div>
    </div>

    <component :is="bodyComponent" v-if="bodyComponent" />
    <KestrelEditorUnsupported v-else :editor="editorType" />

    <div v-if="actions" class="editor__actions">
      <KestrelUiSaveButton
        :state="saveButton.state"
        :off="saveButton.off"
        :reason="t('editor.noChangesToSave')"
        :saved-at="f.expectedUpdatedAt.value"
      />
      <KestrelUiButton type="button" variant="secondary" icon="x" :disabled="saving" @click="emit('cancel')">{{
        t('common.cancel')
      }}</KestrelUiButton>
    </div>
    <KestrelWorkingCopyDialogs
      :discard-open="f.discardOpen.value"
      :state="f.workingCopy.value"
      :dirty="dirty"
      :step="f.question.value?.request ?? null"
      :name="heading || undefined"
      :load-asked="f.copyLoad.asking.value !== null"
      :load-conflict="f.copyLoad.conflict.value"
      :load-values="f.copyLoad.copyValues.value"
      :load-base-unknown="f.copyLoad.baseUnknown.value"
      :fields="conflictFields"
      :blocks-field="f.blocksField.value"
      :workflow="workflow"
      :has-revisions="f.hasRevisions.value"
      @discard="f.discardWorkingCopy"
      @keep="f.discardOpen.value = false"
      @step="(answer: 'run' | 'without' | 'cancel') => f.question.value?.answer(answer)"
      @drop="(yes: boolean) => f.copyLoad.asking.value?.(yes)"
      @resolve="f.copyLoad.resolve"
      @take-copy="f.copyLoad.takeCopyVersion"
      @close-load="f.copyLoad.close"
    />
    <KestrelEditorConflictDialog
      v-if="conflict"
      :conflict="conflict"
      :fields="conflictFields"
      :values="fieldValues"
      :blocks-field="f.blocksField.value"
      :busy="saving"
      :can-recreate="f.canRecreate.value"
      :has-revisions="f.hasRevisions.value"
      :working-copy="f.mergingCopy.value"
      :stored-is-copy="f.storedIsCopy.value"
      :status-now="statusWord(f.statusNow.value)"
      :workflow="workflow"
      @resolve="onResolveConflict"
      @take-stored="f.takeStored"
      @save-mine="onSaveMine"
      @recreate="onRecreate"
      @close="f.dismissConflict"
    />
  </form>
</template>

<style lang="scss">
@use '../assets/scss/editor-frame';
@use '../assets/scss/mixins';
@use '../assets/scss/scope' as *;

#{$root} {
  .editor {
    display: flex;
    flex-direction: column;
    gap: var(--k-space-16);
    flex: 1 1 auto;
    min-height: 0;

    &.editor--record {
      @include editor-frame.record-frame;
    }

    &__notices {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);
      scroll-margin-block-start: var(--k-space-8);
      padding-block-end: var(--k-space-8);
      border-block-end: var(--k-line) solid var(--k-border);

      > * > * {
        scroll-margin-block-start: var(--k-space-8);
      }

      &:not(:has(> * > :not(.editor__limits--quiet, .ui-live-status))) {
        display: contents;
      }
    }
    &__refusals,
    &__rest {
      display: flex;
      flex-direction: column;
      gap: var(--k-space-8);

      &:not(:has(> :not(.editor__limits--quiet, .ui-live-status))) {
        display: contents;
      }
    }

    &__limits--quiet {
      position: absolute;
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
