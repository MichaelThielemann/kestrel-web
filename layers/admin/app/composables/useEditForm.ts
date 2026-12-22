import type { LayoutNode, SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import type { Document } from '#kestrel-admin/types/api'
import { boundaryCast } from '#kestrel/cast'
import { isFieldVisible, slugify } from '#kestrel-admin/utils/kestrel'
import { BLOCKS_FIELD } from '#kestrel-admin/utils/block-fields'
import { findCollection, homeSlugOf } from '#kestrel-admin/utils/collections'
import { assertFormField, buildBody, derivedSlugFields, pruneBlockProps, rememberingValuesEqual, snapshotValues, valuesEqual, writeKeys } from '../utils/edit-form'
import type { SubmitResult } from '../utils/edit-form'
import { planRebase, type StoredRecord } from '../utils/save-conflict'
import type { WorkingCopyView } from '../utils/working-copy'
import type { DisplayText } from '../utils/display-text'
import { useEditFormHistory } from './useEditFormHistory'
import { useHistoryShortcuts } from './useHistoryShortcuts'
import { useValueVersions } from './useValueVersions'
import type { ValueVersions } from './useValueVersions'
import { useEditFormDelivery } from './useEditFormDelivery'
import { useEditFormLocale } from './useEditFormLocale'
import { useEditFormValidation } from './useEditFormValidation'
import { useEditFormLoad } from './useEditFormLoad'
import { useEditFormActions } from './useEditFormActions'
import { useEditDraft } from './useEditDraft'
import { useEditFormFreshness } from './useEditFormFreshness'
import { useWorkingCopy } from './useWorkingCopy'
import { headAuthor } from '../utils/revision-author'
import { confirmDiscard } from '#kestrel-admin/composables/useUnsavedGuard'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useToast } from '#kestrel-admin/composables/useToast'
import { lookUpMedia } from '#kestrel-admin/composables/useMediaPick'

export interface UseEditFormOptions {
  collection: string
  id: string

  locale?: string
  /** The editor's header shows the saved state, so a plain save raises no toast. */
  statusShown?: boolean
}

export function useEditForm(opts: UseEditFormOptions) {
  const { collection, id } = opts
  const deps = useActionDeps()
  const { capabilities } = deps
  const schemaStore = useSchema()
  const { schema } = schemaStore
  const auth = useAuth()
  const { locales: contentLocales, primary: primaryLocale } = useContentLocales()
  const locale = ref(opts.locale?.trim() || primaryLocale.value)

  const fields = ref<Record<string, SerializedField>>({})
  const fieldLayout = ref<LayoutNode[] | undefined>(undefined)
  const mode = ref<'multi' | 'single'>('multi')
  const translatable = ref(false)
  const blocksEnabled = ref(false)
  const workflow = ref<Workflow | undefined>(undefined)
  const editorType = ref('fields')
  const editorOwned = ref<string[]>([])
  const stored = ref(false)
  const baseline = ref<Record<string, unknown>>({})

  const values = reactive<Record<string, unknown>>({})
  const versions = useValueVersions()
  const savedVersions = shallowRef<ValueVersions>({})
  const formError = ref<DisplayText>('')
  const formErrorTone = ref<'error' | 'warning'>('error')
  const gone = ref(false)
  const sessionExpired = ref(false)
  const saving = ref(false)

  const blocksField = computed(() => (blocksEnabled.value ? BLOCKS_FIELD : ''))
  const slugKeys = computed(() => Object.keys(fields.value).filter((k) => fields.value[k]?.type === 'slug'))
  const derived = computed(() => derivedSlugFields(fields.value))
  const following = reactive<Record<string, boolean>>({})

  const { errors, errorReasons, blockErrors, rowErrors, validateOne, validateAll, validateBlocksClientSide, markInvalid, invalidLabels, limitPlaces, limitBlocked, limitBlocks, blockReveal, revealLimitBlock } = useEditFormValidation({
    fields,
    values,
    blocksField,
    t: deps.t,
    lang: deps.lang,
    written: () => writtenKeys.value,
    mediaTypes: async (ids) => {
      if (!capabilities.has('listMedia')) return {}
      const items = await lookUpMedia(deps.api, capabilities.route('listMedia'), ids, locale.value)
      return Object.fromEntries(items.map((item) => [item.id, item.contentType]))
    },
  })

  const {
    translations, primaryTitle, source, sourceFailure, retrySource, staleByLocale, currentStale, applyState, refreshState,
    missingTranslation, copySourceLocales, copySourceDefault, showCopyTranslation,
    setTranslations, loadTranslationContext, markCopied,
  } = useEditFormLocale({ deps, collection, id, mode, translatable, locale, primaryLocale, contentLocales })

  const { delivery, deliveryLoading, deliveryWait, loadDelivery, trackDelivery, noteDeliveryToast } = useEditFormDelivery({ deps, collection, id, locale: () => locale.value })
  const deliveryEnabled = computed(() => capabilities.hasVerb(collection, 'publishStatus'))
  const hasDelivery = computed(() => findCollection(schema.value, collection)?.published ?? false)

  const { canUndo, canRedo, recordHistory, undo, redo, resetHistory } = useEditFormHistory({
    values,
    versions,
    onRestore: () => {
      for (const k of Object.keys(errors)) Reflect.deleteProperty(errors, k)
      for (const k of Object.keys(errorReasons)) Reflect.deleteProperty(errorReasons, k)
      formError.value = ''
    },
  })

  const workingCopy = useWorkingCopy({
    deps, collection, id, locale, mode, workflow,
    dirty: () => dirty.value,
    save: async () => (await submit()).ok,
    reload: () => reload(),
    warn: (message) => {
      formErrorTone.value = 'warning'
      formError.value = message
    },
    fourEyes: () => findCollection(schema.value, collection)?.workingCopy?.fourEyes === true,
    pageChanged: (copy, base) => mergeCopyOntoPage(copy, base),
  })

  const { fieldKeys, formValuesOf, rebaseline, reload, init, setInFlightSnapshot, readStored, readPage, rebaseOnto: rebaseValuesOnto, loadedUpdatedAt, baselineGeneration } = useEditFormLoad({
    deps, schema, collection, id, locale, values, versions, savedVersions, fields, fieldLayout, mode, translatable,
    blocksEnabled, workflow, editorType, editorOwned, stored, baseline,
    blocksField, slugKeys, derived, following, blockErrors, rowErrors, resetHistory,
    setTranslations, loadTranslationContext, loadDelivery, overlay: workingCopy.overlay,
  })

  function rebaseOnto(record: StoredRecord, keep: Record<string, unknown>) {
    formError.value = ''
    rebaseValuesOnto(record, keep)
  }

  const equalToSaved = rememberingValuesEqual()
  const compared = new Map<string, { version: number; saved: unknown; equal: boolean }>()
  function changed(key: string): boolean {
    const version = versions.of(key)
    if (version === undefined) return !valuesEqual(values[key], baseline.value[key])
    if (version === savedVersions.value[key]) return false
    const saved = baseline.value[key]
    const last = compared.get(key)
    if (last?.version === version && last.saved === saved) return !last.equal
    const equal = equalToSaved(values[key], saved)
    compared.set(key, { version, saved, equal })
    return !equal
  }
  const dirty = computed(() => {
    void versions.revision.value
    return [...new Set([...Object.keys(values), ...Object.keys(baseline.value)])].some(changed)
  })
  const dirtyKeys = computed(() => {
    void versions.revision.value
    return fieldKeys().filter(changed)
  })
  const writtenKeys = computed(() => (mode.value === 'single' || id === 'new' ? fieldKeys() : dirtyKeys.value))

  const statusField = computed(() => workflow.value?.field ?? '')
  const savedStatus = computed(() =>
    statusField.value ? (boundaryCast<string | undefined>(baseline.value[statusField.value], 'json') ?? '') : '',
  )

  const renderableFields = computed<Record<string, SerializedField>>(() =>
    Object.fromEntries(Object.entries(fields.value).filter(([k]) => !editorOwned.value.includes(k))),
  )

  const partialRead = computed(() =>
    mode.value === 'single'
    && findCollection(schema.value, collection)?.blocks?.publicReadsOmitHidden === true
    && !capabilities.hasVerb(collection, 'getAny'),
  )
  const canWrite = computed(() => {
    if (partialRead.value) return false
    const writeVerb = mode.value === 'single' ? 'set' : id === 'new' ? 'create' : 'update'
    return capabilities.hasVerb(collection, writeVerb)
  })
  const canRecreate = computed(() => capabilities.hasVerb(collection, mode.value === 'single' ? 'set' : 'create'))
  const canSave = computed(() => {
    if (!canWrite.value) return false
    if (gone.value) return canRecreate.value
    return !stored.value || missingTranslation.value || dirty.value
  })

  useHistoryShortcuts({ enabled: () => canWrite.value && !saving.value, undo, redo })

  function writeField(name: string, value: unknown) {
    values[name] = value
    versions.bump(name)
  }

  function setField(name: string, value: unknown, coalesceAs: string = name) {
    assertFormField(name, fields.value, collection)
    recordHistory(coalesceAs)
    values[name] = value
    versions.bump(name)

    if (name === blocksField.value && blockErrors.value.size) {
      const editedId = /^content:prop:([^:]+):/.exec(coalesceAs)?.[1]
      if (editedId && blockErrors.value.has(editedId)) {
        const next = new Map(blockErrors.value)
        next.delete(editedId)
        blockErrors.value = next
      }
    }

    if (rowErrors[name]) Reflect.deleteProperty(rowErrors, name)

    if (name in derived.value) following[name] = false
    for (const [target, from] of Object.entries(derived.value)) {
      if (from !== name || !following[target]) continue
      values[target] = slugify(typeof value === 'string' ? value : '')
      versions.bump(target)
      validateOne(target)
    }
    formError.value = ''
    validateOne(name)

    for (const [n, f] of Object.entries(fields.value)) if (!isFieldVisible(f, values)) { errors[n] = ''; Reflect.deleteProperty(errorReasons, n) }
  }

  function loadSnapshot(snapshot: Record<string, unknown>): void {
    const next = formValuesOf(snapshot)
    for (const key of fieldKeys()) {
      if (key !== statusField.value) setField(key, next[key])
    }
  }

  function bodyFor(dirty: string[]): Record<string, unknown> {
    const keys = writeKeys(dirty, fields.value, missingTranslation.value)
    const body = buildBody(keys, values, slugKeys.value, translatable.value, locale.value, homeSlugOf(schema.value))
    if (blocksField.value && keys.includes(blocksField.value)) {
      const fieldsByType = Object.fromEntries(useBlocks().blocks.value.map((d) => [d.name, d.fields]))
      body[blocksField.value] = pruneBlockProps(values[blocksField.value], fieldsByType)
    }
    return body
  }

  const draft = useEditDraft({
    site: useRuntimeConfig().app.baseURL,
    account: auth.identity.value?.id ?? null,
    collection,
    id,
    locale: () => locale.value,
    values,
    valuesRevision: versions.revision,
    dirtyKeys: () => dirtyKeys.value,
    loadedUpdatedAt: () => loadedUpdatedAt.value,
    fieldKeys,
    apply: (name, value) => setField(name, value, 'draft:restore'),
  })

  function applySaved(saved: Document) {
    const record = workingCopy.adopt(saved) ?? saved
    setTranslations(record)
    rebaseline(record)
    void refreshState()
    draft.afterSave()
  }

  let mounted = true
  onUnmounted(() => { mounted = false })
  const editorOpen = () => mounted && auth.authenticated.value
  const sessionNotice = computed(() => sessionExpired.value && auth.authenticated.value)

  async function recheckSession(): Promise<void> {
    await auth.checkSession()
    await schemaStore.load()
  }

  const actions = useEditFormActions({
    contentLocales: () => contentLocales.value,
    deps,
    statusShown: opts.statusShown === true,
    homeSlug: () => homeSlugOf(schema.value),
    collection,
    id,
    mode,
    deliveryEnabled,
    hasDelivery,
    workflow,
    statusField,
    values,
    saving,
    blocksField,
    fields,
    formError,
    formErrorTone,
    gone,
    sessionExpired,
    errors,
    errorReasons,
    rowErrors,
    blockErrors,
    fieldKeys,
    dirtyKeys: () => dirtyKeys.value,
    bodyFor,
    writesCopy: () => workingCopy.writesCopy(dirtyKeys.value),
    copyRebase: () => (workingCopy.rebasing.value === null ? null : { copyUpdatedAt: workingCopy.rebasing.value }),
    liveRefused: () => keepValuesOnLivePage(),
    setField,
    writeField,
    validateAll,
    validateBlocksClientSide,
    limitBlocked,
    applySaved,
    loadDelivery,
    trackDelivery,
    noteDeliveryToast,
    setInFlightSnapshot,
    onTranslationCopied: markCopied,
    recheckSession,
    editorOpen,
    toasts: useToast(),
    locale,
    baseline,
    loadedUpdatedAt,
    readStored: () => readStored(),
    rebaseOnto,
  })
  const { copyTranslation, revealError, revealMoves, registerRevealError, conflict } = actions
  watch(conflict, (open) => {
    if (open === null) workingCopy.endRebase()
  })

  const workflowSync = ref(0)

  async function keepValuesOnLivePage(): Promise<void> {
    const page = await readPage()
    if (page === null) return
    workingCopy.setLive(page.row)
    const status = statusField.value
    rebaseOnto(page, Object.fromEntries(Object.entries(snapshotValues(values)).filter(([key]) => key !== status)))
    formErrorTone.value = 'warning'
    formError.value = deps.t('workingCopy.liveRefused')
    void loadDelivery()
    workflowSync.value += 1
  }

  async function mergeCopyOntoPage(copy: WorkingCopyView, sentBase: Record<string, unknown> | null | undefined): Promise<void> {
    const page = await readPage()
    if (page === null) {
      await reload()
      formErrorTone.value = 'warning'
      formError.value = deps.t('workingCopy.applyPageChanged')
      return
    }
    const base = sentBase ?? (await workingCopy.baseSnapshot(copy))
    workingCopy.setLive(page.row)
    const status = statusField.value
    const plan = planRebase({
      fieldKeys: fieldKeys().filter((key) => key !== status),
      baseline: formValuesOf(base),
      values: snapshotValues(values),
      stored: page.values,
      blocksField: blocksField.value,
      locale: locale.value,
    })
    workingCopy.startRebase(copy)
    workflowSync.value += 1
    void loadDelivery()
    if (plan.kind === 'merge' && workingCopy.live.value) {
      rebaseOnto(page, plan.keep)
      await submit()
      return
    }
    if (!workingCopy.live.value) rebaseOnto(page, Object.fromEntries(Object.entries(snapshotValues(values)).filter(([key]) => key !== status)))
    conflict.value = plan.kind === 'merge' ? { kind: 'overlap', stored: page, keep: plan.keep, fields: [], blocks: false } : { ...plan, kind: 'overlap', stored: page }
  }

  const refused = (): Promise<SubmitResult> => Promise.resolve({ ok: false })
  const recreate = (): Promise<SubmitResult> => (canRecreate.value ? actions.recreate() : refused())
  function takeStored(): void {
    const before = loadedUpdatedAt.value
    const dropped = actions.takeStored()
    if (dropped) draft.keep(dropped, before)
  }
  const submit = (): Promise<SubmitResult> => {
    if (!canWrite.value) return refused()
    return gone.value ? recreate() : actions.submit()
  }
  const setStatus = (next: string): Promise<SubmitResult> => (canWrite.value ? actions.setStatus(next) : refused())

  const ready = init().then(() => draft.begin())

  const freshness = useEditFormFreshness({
    enabled: () => id !== 'new' && stored.value && loadedUpdatedAt.value !== null && !saving.value && conflict.value === null,
    dirty: () => dirty.value,
    loadedUpdatedAt: () => loadedUpdatedAt.value,
    fieldKeys,
    locale: () => locale.value,
    baseline: () => baseline.value,
    readStored: () => readStored(true),
    apply: (record) => {
      rebaseOnto(record, {})
      void refreshState()
    },
    adopt: (updatedAt) => {
      loadedUpdatedAt.value = updatedAt
    },
    reload: async () => {
      formError.value = ''
      await reload()
    },
    confirmDiscard: () => confirmDiscard(deps.t('editor.discardConfirm')),
    author: () => headAuthor(deps, collection, id, locale.value),
  })
  watch(conflict, (open) => {
    if (open) freshness.dismiss()
  })

  const newerStoredAt = ref<number | null>(null)
  watch(freshness.change, (change) => {
    if (change && !change.reloaded) newerStoredAt.value = Math.max(newerStoredAt.value ?? 0, change.at)
  })
  const behind = computed(() => newerStoredAt.value !== null && (loadedUpdatedAt.value ?? 0) < newerStoredAt.value)

  function dismissConflict(): void {
    const open = conflict.value
    actions.dismissConflict()
    if (open?.kind !== 'overlap') return
    formError.value = ''
    void freshness.notice(open.stored.updatedAt)
  }

  return {
    collection,
    locale,
    mode,
    fields,
    fieldLayout,
    renderableFields,
    translatable,
    deliveryEnabled,
    hasDelivery,
    delivery,
    deliveryLoading,
    deliveryWait,
    translations,
    primaryTitle,
    source,
    sourceFailure,
    retrySource,
    staleByLocale,
    currentStale,
    applyState,
    missingTranslation,
    copySourceLocales,
    copySourceDefault,
    showCopyTranslation,
    copyTranslation,
    blocksEnabled,
    blocksField,
    editorType,
    workflow,
    values,
    valuesRevision: versions.revision,
    errors,
    errorReasons,
    blockErrors,
    rowErrors,
    following,
    formError,
    formErrorTone,
    sessionNotice,
    dirty,
    canSave,
    canWrite,
    partialRead,
    savedStatus,
    savedValues: baseline,
    baselineGeneration,
    draftOffer: draft.offer,
    restoreDraft: draft.restore,
    discardDraft: draft.discard,
    saving,
    ready,
    setField,
    validateAll,
    markInvalid,
    invalidLabels,
    limitBlocks,
    limitPlaces,
    limitBlocked,
    blockReveal,
    revealLimitBlock,
    submit,
    setStatus,
    reload,
    expectedUpdatedAt: loadedUpdatedAt,
    conflict,
    resolveOverlap: actions.resolveOverlap,
    keptBlocks: actions.keptBlocks,
    takeStored,
    saveMine: actions.saveMine,
    recreate,
    gone,
    canRecreate,
    hasRevisions: computed(() => capabilities.hasVerb(collection, 'revisions')),
    workingCopy: workingCopy.view,
    workflowSync,
    mergingCopy: computed(() => (workingCopy.rebasing.value === null ? null : workingCopy.live.value ? 'live' : 'offline')),
    applyWorkingCopy: workingCopy.apply,
    discardWorkingCopy: workingCopy.discard,
    discardOpen: workingCopy.discardOpen,
    askDiscardWorkingCopy: workingCopy.askDiscard,
    loadSnapshot,
    writesWorkingCopy: computed(() => workingCopy.writesCopy(dirtyKeys.value)),
    dismissConflict,
    behind,
    storedChange: freshness.change,
    checkFreshness: freshness.check,
    reloadStored: freshness.reload,
    dismissStoredChange: freshness.dismiss,
    registerRevealError,
    revealError,
    revealMoves,
    undo,
    redo,
    canUndo,
    canRedo,
  }
}
