import type { LayoutNode, SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { isAccountChanged } from '../utils/account-state'
import type { Document, EventRelayStatus } from '#kestrel-admin/types/api'
import {
  deliveryFailedText,
  followWrite,
  isWithdrawn,
  ownDeliveryStatus,
  RETRY_TOAST_MS,
} from '../actions/steps/delivery'
import { boundaryCast } from '#kestrel/cast'
import { flattenBlockTree } from '../utils/block-flatten'
import { findInTree, type BlockRow } from '../utils/block-tree'
import { BLOCK_SCOPE_PREFIX } from '../utils/editor-form-context'
import { addressOf, isFieldVisible } from '#kestrel-admin/utils/kestrel'
import { BLOCKS_FIELD } from '#kestrel-admin/utils/block-fields'
import { findCollection, startPageOf } from '#kestrel-admin/utils/collections'
import type { EmptyTranslation } from '../utils/field-source'
import { dropEmpty, isBlank } from '../utils/revision-normalize'
import {
  assertFormField,
  blocksOf,
  buildBody,
  derivedSlugFields,
  snapshotValues,
  valuesEqual,
  withPropDefaults,
  writeKeys,
  sentKeys,
  addressFields,
  isBlankAddress,
  startPageAt,
} from '../utils/edit-form'
import type { SubmitResult } from '../utils/edit-form'
import { followBlockMarks } from '../utils/form-marks'
import { fieldContentEqual, isTextField, type FormShape } from '../utils/field-content'
import { planCopyMerge, planRebase, sameFieldValue, type StoredRecord } from '../utils/save-conflict'
import type { WorkingCopyView } from '../utils/working-copy'
import { withoutLinks, type DisplayText } from '../utils/display-text'
import { resolveLocalized } from '../utils/localized'
import { apiErrorDisplay, withOwnFix } from '../utils/api-failure'
import type { SavedCorrections } from '../actions/types'
import { showApplyFailure, showCorrections } from '../actions/steps/form'
import { correctionsOf, withoutCorrections } from '../utils/corrections'
import { toApiFailure } from '../actions/steps/api'
import { fieldLabel } from '../utils/field-label'
import { humanizeFieldName } from '../utils/humanize'
import { useEditFormHistory } from './useEditFormHistory'
import { useHistoryShortcuts } from './useHistoryShortcuts'
import { panelChanged } from '../utils/history-reach'
import { useValueVersions } from './useValueVersions'
import type { ValueVersions } from './useValueVersions'
import { useStoredNulls } from './useStoredNulls'
import { useEditFormDelivery } from './useEditFormDelivery'
import { useEditFormLocale } from './useEditFormLocale'
import { useEditFormValidation } from './useEditFormValidation'
import { useEditFormLoad } from './useEditFormLoad'
import { patternRulesReady, preparePatterns } from '#kestrel-admin/composables/usePatternEngine'
import { useEditFormActions } from './useEditFormActions'
import { useRemovedContent } from './useRemovedContent'
import { useEditDraft } from './useEditDraft'
import { readableValues } from '../utils/readable-values'
import { knownTitles } from '../utils/known-titles'
import { useEditFormFreshness } from './useEditFormFreshness'
import { useWorkingCopy } from './useWorkingCopy'
import { useCopyLoad } from './useCopyLoad'
import { useFieldUploads } from './useFieldUploads'
import type { SaveRefusal, WorkflowDialogRequest } from '../utils/workflow-transitions'
import { recordTitle } from '../utils/record-title'
import { headAuthor } from '../utils/revision-author'
import { copyRowMemory, rowsAreStored, rowsStayed, type RowMemory } from '../utils/row-memory'
import { withoutStrays, type StraySchema, type StrayValue } from '../utils/stray-values'
import { withoutParts } from '#kestrel-core/undeclared'
import fieldTypes from '#kestrel/field-types'
import { canRestoreStored, canRestoreVersions } from '../utils/stored-version'
import { apiErrorCode, toApiError } from '#kestrel-core/app/utils/api-error'
import { useActionDeps } from '#kestrel-admin/composables/useActionDeps'
import { useAuth } from '#kestrel-admin/composables/useAuth'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { formOrder, gapList, type GapGroup, type GapSchema } from '../utils/gap-places'
import { useGapRefusal } from './useGapRefusal'
import { isGapMessage } from '../utils/row-gaps'
import { namesRefusal, unshownFields } from '../utils/notice-place'
import { incompleteNotice, placesElsewhere } from '../utils/gap-notice'
import { followRowErrors } from '../utils/row-errors'
import { useContentLocales } from '#kestrel-admin/composables/useContentLocales'
import { useSchema } from '#kestrel-admin/composables/useSchema'
import { useToast } from '#kestrel-admin/composables/useToast'
import { lookUpMedia } from '#kestrel-admin/utils/media-lookup'
import { useConfirmQuestion } from '#kestrel-admin/composables/useConfirmQuestion'
import { changesQuestion } from '../utils/questions'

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
  const askDiscard = useConfirmQuestion()
  const { capabilities } = deps
  const schemaStore = useSchema()
  const { schema } = schemaStore
  const auth = useAuth()
  const { locales: contentLocales, primary: primaryLocale } = useContentLocales()
  const locale = ref(opts.locale?.trim() || primaryLocale.value)

  const declaredFields = ref<Record<string, SerializedField>>({})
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
  const fields = computed(() => addressFields(declaredFields.value, startPageOf(schema.value, collection), values))
  const versions = useValueVersions()
  const savedVersions = shallowRef<ValueVersions>({})
  const formError = ref<DisplayText>('')
  const formErrorTone = ref<'error' | 'warning'>('error')
  const corrected = shallowRef<SavedCorrections | null>(null)
  const gone = ref(false)
  const sessionExpired = ref(false)
  const saving = ref(false)

  const blocksField = computed(() => (blocksEnabled.value ? BLOCKS_FIELD : ''))
  const blockFields = (): FormShape['blockFields'] =>
    Object.fromEntries(useBlocks().blocks.value.map((def) => [def.name, def.fields]))
  const contentEqual = fieldContentEqual(() => ({
    fields: fields.value,
    blocksField: blocksField.value,
    blockFields: blockFields(),
  }))
  const sameStored = (key: string, a: unknown, b: unknown): boolean =>
    sameFieldValue(key, a, b, locale.value, contentEqual)
  const slugKeys = computed(() => Object.keys(fields.value).filter((k) => fields.value[k]?.type === 'slug'))
  const storedNulls = useStoredNulls(versions, (name) => !contentChanged(name))
  const nullCounts = (name: string): boolean =>
    fields.value[name]?.localized === true &&
    locale.value !== primaryLocale.value &&
    name !== statusField.value &&
    !slugKeys.value.includes(name)
  const nullDiffers = (name: string, a: Record<string, unknown>, b: Record<string, unknown>): boolean =>
    nullCounts(name) && (a[name] === null) !== (b[name] === null)
  const nullChanged = (name: string): boolean => nullCounts(name) && storedNulls.differs(name)
  const derived = computed(() => derivedSlugFields(fields.value))
  const following = reactive<Record<string, boolean>>({})

  const declared = (): StraySchema => ({ fields: fields.value, blocks: useBlocks().blocks.value, fieldTypes })
  const placeSchema = (): GapSchema => ({
    fields: fields.value,
    blocks: useBlocks().blocks.value,
    order: formOrder(fields.value, fieldLayout.value, findCollection(schema.value, collection)?.seoFields),
  })

  const {
    errors,
    errorReasons,
    gaps,
    blockErrors,
    rowErrors,
    validateOne,
    leaveField,
    holdRefused,
    validateAll,
    refuseEmpty,
    emptyPlaces,
    markGaps,
    refusedGaps,
    stillEmpty,
    quiet,
    openGaps,
    validateBlocksClientSide,
    markInvalid,
    holdsInput,
    heldPlaces,
    heldCause,
    kept,
    rowMemory,
    limitPlaces,
    limitBlocked,
    limitBlocks,
    blockReveal,
    revealLimitBlock,
    showBlock,
  } = useEditFormValidation({
    fields,
    values,
    blocksField,
    t: deps.t,
    lang: deps.lang,
    written: () => writtenKeys.value,
    heldChanged: () => void actions.followMarks(),
    saved: () => baseline.value,
    readOnly: () => !canWrite.value,
    mayBeEmpty,
    creates: () => id === 'new',
    savesLive,
    placeSchema,
    mediaTypes: async (ids) => {
      if (!capabilities.has('listMedia')) return {}
      const items = await lookUpMedia(deps.api, capabilities.route('listMedia'), ids, locale.value)
      return Object.fromEntries(items.map((item) => [item.id, item.contentType]))
    },
  })

  const namedPlaces = (groups: GapGroup[]) =>
    [groups, values, placeSchema(), deps.lang?.() ?? 'en', deps.t, locale.value] as const
  const gapRefusal = useGapRefusal({
    formError,
    t: deps.t,
    blocksField: () => blocksField.value,
    mark: markGaps,
    listed: (groups) => gapList(...namedPlaces(groups)),
    empty: () => emptyPlaces(),
    shared: (pointer) => fields.value[pointer.split('/')[1] ?? '']?.localized !== true,
    elsewhere: (groups) => placesElsewhere(groups, locale.value, fields.value),
  })

  const {
    translations,
    stored: storedLocales,
    primaryTitle,
    source,
    sourceFailure,
    retrySource,
    staleByLocale,
    currentStale,
    applyState,
    refreshState,
    missingTranslation,
    newInRow,
    copySourceLocales,
    copySourceDefault,
    showCopyTranslation,
    setTranslations,
    loadTranslationContext,
    markCopied,
  } = useEditFormLocale({
    deps,
    collection,
    id,
    mode,
    translatable,
    locale,
    primaryLocale,
    contentLocales,
    fields,
    statusField: computed(() => workflow.value?.field),
  })

  const {
    delivery,
    deliveryLoading,
    deliveryFailure,
    deliveryWait,
    loadDelivery,
    recheckDelivery,
    snapshotDelivery,
    followChange,
    trackDelivery,
    followRetry,
    noteDeliveryToast,
    wasOnline,
  } = useEditFormDelivery({ deps, collection, id, locale: () => locale.value })
  const deliveryEnabled = computed(() => capabilities.hasVerb(collection, 'publishStatus'))
  const hasDelivery = computed(() => findCollection(schema.value, collection)?.published ?? false)
  const versionHidden = (copy: boolean): boolean =>
    findCollection(schema.value, collection)?.versionHidden === true &&
    stored.value &&
    (!copy || loadedUpdatedAt.value === null)

  let edited: (depth: number) => void = () => {}
  let followRestore: () => readonly string[] = () => []
  const { canUndo, canRedo, recordHistory, ownStep, peek, undo, redo, resetHistory, depth, restores } =
    useEditFormHistory({
      values,
      versions,
      rowMemory,
      onRecord: (count) => edited(count),
      beforeRestore: () => {
        followRestore = watchEdits()
      },
      onRestore: () => {
        for (const name of followRestore()) validateOne(name)
        followNotice()
      },
    })

  function watchEdits(): (edited?: readonly string[]) => readonly string[] {
    const markRefused = holdRefused()
    const before = { ...toRaw(values) }
    return (edited) => {
      const names =
        edited ??
        Object.keys({ ...before, ...values }).filter(
          (name) => JSON.stringify(before[name]) !== JSON.stringify(values[name]),
        )
      for (const name of names) {
        const marked = rowErrors[name]
        if (marked) followRowErrors(marked, before[name], toRaw(values[name]))
        if (marked && !Object.keys(marked).length) Reflect.deleteProperty(rowErrors, name)
        if (name === blocksField.value && blockErrors.value.size)
          blockErrors.value = followBlockMarks(
            blockErrors.value,
            blocksOf(before, name),
            blocksOf(values, name),
            (message) => isGapMessage(deps.t, message),
            stillEmpty,
          )
      }
      markRefused()
      return names
    }
  }

  function followNotice(): void {
    for (const [name, field] of Object.entries(fields.value)) {
      if (!errors[name] || isFieldVisible(field, values) || !isGapMessage(deps.t, errors[name])) continue
      errors[name] = ''
      Reflect.deleteProperty(errorReasons, name)
    }
    if (!gapRefusal.follow() && !actions.followMarks()) formError.value = ''
  }

  const heard = shallowRef<{ status: unknown } | null>(null)
  const readStatus = (): unknown => (workflow.value === undefined ? undefined : baseline.value[workflow.value.field])
  const knownStatus = (): unknown => (heard.value === null ? readStatus() : heard.value.status)
  const stepping = ref<string | null>(null)
  let leaving = false
  const alone = shallowRef(false)
  let aloneVersion: number | null = null
  let steps = 0

  const unreadView = shallowRef<DisplayText>('')

  function warn(message: DisplayText) {
    formErrorTone.value = 'warning'
    formError.value = message
  }

  async function replacing<T>(flow: () => T | Promise<T>): Promise<T> {
    const done = uploads.replacing()
    try {
      return await flow()
    } finally {
      done()
    }
  }

  function replacingWhile(open: () => boolean): void {
    let done: (() => void) | null = null
    watch(open, (now) => {
      if (now) done ??= uploads.replacing()
      else {
        done?.()
        done = null
      }
    })
  }

  const discardAndReload = () => reload(() => kept.clear())

  const workingCopy = useWorkingCopy({
    deps,
    collection,
    id,
    locale,
    mode,
    workflow,
    dirty: () => dirty.value,
    savedStatus: knownStatus,
    save: () => submit(),
    reload: () => discardAndReload(),
    applying: () => snapshotDelivery(),
    applied: async (answer) => {
      const stored = withoutCorrections(answer)
      try {
        await sync()
      } catch {
        workingCopy.drop()
        if (stored._translations !== undefined) {
          setTranslations(stored)
          void refreshState()
        }
        takeRow(stored, unsavedValues())
      }
      showCorrections(deps, actions.port(), correctionsOf(answer))
      await followDelivery(answer)
    },
    sync: () => sync(),
    hold: (work) => holdSaves(work),
    agree: (parts, again) => removedContent.agreeToPublish(parts, again),
    agreedNumber: (agreed) => removedContent.agreedToPublish(agreed),
    warn: (message) => warn(message),
    warnUnread: (message) => {
      formError.value = ''
      unreadView.value = message
    },
    signedOut: () => {
      warn(deps.t('workingCopy.discardFailed'))
      sessionExpired.value = true
    },
    takeUnread: (entry) => {
      kept.clear()
      takeRow(entry, {})
    },
    fourEyes: () => findCollection(schema.value, collection)?.workingCopy?.fourEyes === true,
    partial: () => findCollection(schema.value, collection)?.partial === true,
    pageChanged: (copy, base) => mergeCopyOntoPage(copy, base),
    published: async (sent) => {
      const page = await readPage()
      const live = workflow.value?.live
      if (page === null || live === undefined || page.row[statusField.value] !== live) return false
      const theirs = formValuesOf(sent.snapshot)
      return fieldKeys()
        .filter((key) => key !== statusField.value && key in sent.snapshot)
        .every((key) => sameStored(key, theirs[key], page.values[key]) && !nullDiffers(key, sent.snapshot, page.row))
    },
  })

  const unjudgeable = ref(false)
  const prepare = (declared: Record<string, SerializedField>) =>
    preparePatterns(declared, useBlocks().blocks.value)?.then((failed) => {
      unjudgeable.value = failed
    }) ?? null

  const {
    storedAddresses,
    fieldKeys,
    formValuesOf,
    rebaseline,
    reload: readAgain,
    init,
    readStored,
    readPage,
    rebaseOnto: rebaseValuesOnto,
    takeRow,
    loadedUpdatedAt,
    baselineGeneration,
  } = useEditFormLoad({
    deps,
    schema,
    collection,
    id,
    locale,
    primaryLocale,
    values,
    versions,
    savedVersions,
    storedNulls,
    fields: declaredFields,
    fieldLayout,
    mode,
    translatable,
    blocksEnabled,
    workflow,
    editorType,
    editorOwned,
    stored,
    baseline,
    blocksField,
    slugKeys,
    derived,
    following,
    blockErrors,
    rowErrors,
    resetHistory,
    setTranslations,
    refreshState,
    loadTranslationContext,
    loadDelivery,
    overlay: workingCopy.overlay,
    taken: workingCopy.commit,
    replaced: () => uploads.valuesReplaced(),
    prepare,
  })

  let readsStarted = 0
  let readsApplied = 0

  async function readBack(
    keepUnsaved: boolean,
    beforeApply?: () => void,
    before = snapshotValues(values),
    again = true,
  ): Promise<void> {
    const takenAtStart = newestTaken()
    const turn = ++readsStarted
    let outdated = false
    await readAgain((row) => {
      outdated = newestTaken() !== takenAtStart || turn < readsApplied
      if (outdated) return
      readsApplied = turn
      beforeApply?.()
      takeRead(row, keepUnsaved ? baseline.value : discardedFrom(before))
    })
    if (outdated && (again || !keepUnsaved)) await readBack(keepUnsaved, beforeApply, before, false)
  }

  const newestTaken = (): string => `${baselineGeneration.value}:${loadedUpdatedAt.value}`

  function discardedFrom(before: Record<string, unknown>): Record<string, unknown> {
    const taken = Object.entries(snapshotValues(values)).filter(([key, value]) =>
      sameStored(key, value, baseline.value[key]),
    )
    return { ...before, ...Object.fromEntries(taken) }
  }

  function takeRead(row: Document | null, from: Record<string, unknown>): void {
    if (row === null || typeof row.updatedAt !== 'number') {
      const typed = Object.entries(snapshotValues(values)).filter(([key, value]) => !sameStored(key, value, from[key]))
      setTranslations(row)
      takeRow(row, Object.fromEntries(typed))
      void refreshState()
      return
    }
    const record: StoredRecord = { row, values: formValuesOf(row), updatedAt: row.updatedAt }
    const plan = planAgainst(record, from)
    if (plan.kind === 'merge') {
      setTranslations(row)
      takeRow(row, plan.keep)
      void refreshState()
      return
    }
    baseline.value = from
    conflict.value = { ...plan, kind: 'overlap', stored: record }
  }

  const reload = (beforeApply?: () => void) => replacing(() => readBack(false, beforeApply))

  const copyLoad = useCopyLoad({
    replacing,
    locale,
    fieldKeys,
    statusField: computed(() => workflow.value?.field ?? ''),
    blocksField,
    blockFields,
    equal: contentEqual,
    nullDiffers,
    values,
    formValuesOf,
    dirty: () => hasUnsavedInput(),
    revision: () => versions.revision.value,
    loadedUpdatedAt: () => loadedUpdatedAt.value,
    replace: (page) => rebaseOnto(page, {}),
    loaded: () => uploads.valuesReplaced(),
    reload: () => discardAndReload(),
    failed: (e) => {
      formErrorTone.value = 'warning'
      formError.value = apiErrorDisplay(deps.t, e, deps.t('workingCopy.loadFailed'))
    },
    readPage: () => readPage(),
    readCopy: workingCopy.readWithBase,
    recordHistory,
    historyDepth: depth,
    writeField: (name, value, asNull) => {
      writeField(name, value)
      storedNulls.mark(name, asNull)
    },
  })
  edited = copyLoad.edited
  watch(versions.revision, () => kept.prune(), { flush: 'post' })

  watch(
    baselineGeneration,
    () => {
      heard.value = null
      unreadView.value = ''
      copyLoad.forget()
    },
    { flush: 'sync' },
  )

  function rebaseOnto(record: StoredRecord, keep: Record<string, unknown>) {
    formError.value = ''
    copyLoad.carried(() => rebaseValuesOnto(record, keep))
  }

  function changedStatus(record: StoredRecord): string | undefined {
    const field = workflow.value?.field
    if (field === undefined || !workingCopy.enabled.value) return undefined
    const status = record.row[field]
    return typeof status === 'string' && status !== readStatus() ? status : undefined
  }

  const compared = new Map<string, { version: number; saved: unknown; equal: boolean }>()
  const changed = (key: string): boolean => contentChanged(key) || nullChanged(key)
  function contentChanged(key: string): boolean {
    const version = versions.of(key)
    if (version === undefined) return !valuesEqual(values[key], baseline.value[key])
    if (version === savedVersions.value[key]) return false
    const saved = baseline.value[key]
    const last = compared.get(key)
    if (last?.version === version && last.saved === saved) return !last.equal
    const equal = contentEqual(key, values[key], saved)
    compared.set(key, { version, saved, equal })
    return !equal
  }
  const dirty = computed(() => {
    void versions.revision.value
    return [...new Set([...Object.keys(values), ...Object.keys(baseline.value)])].some(changed) || holdsInput.value
  })
  const dirtyKeys = computed(() => {
    void versions.revision.value
    return fieldKeys().filter(changed)
  })
  const unsentAddress = computed(() => {
    const home = startPageAt(startPageOf(schema.value, collection), values)
    if (!home || !stored.value || !slugKeys.value.includes(home.field)) return undefined
    return !values[home.field] && storedAddresses.value[home.field] !== home.slug ? home.field : undefined
  })
  const sentDirtyKeys = computed(() => {
    void versions.revision.value
    return fieldKeys().filter((key) => key === unsentAddress.value || changed(key))
  })
  const unsaved = computed(() => dirty.value || unsentAddress.value !== undefined)
  const hasUnsavedInput = (): boolean => dirty.value || kept.texts().length > 0
  function leaveText(): string | undefined {
    const losses = kept.losses()
    if (losses.length === 0) return undefined
    const said = losses.length === 1 ? losses[0]! : deps.t('ask.changes.lostMany', { n: losses.length })
    return dirty.value ? `${deps.t('ask.changes.text')} ${said}` : said
  }
  const writtenKeys = computed(() => {
    const whole = mode.value === 'single' || id === 'new' || gone.value
    const chosen = sentKeys({
      whole,
      copy: !whole && workingCopy.writesCopy(sentDirtyKeys.value),
      alone: alone.value,
      status: workflow.value?.field,
      fieldKeys: fieldKeys(),
      dirtyKeys: sentDirtyKeys.value,
    })
    return writeKeys(chosen, fields.value, newInRow.value)
  })

  function savesLive(): boolean {
    const current = workflow.value
    return (
      current === undefined || (!workingCopy.writesCopy(sentDirtyKeys.value) && values[current.field] === current.live)
    )
  }

  function mayBeEmpty(): boolean {
    void versions.revision.value
    return mode.value !== 'single' && stored.value && !gone.value
  }

  const statusField = computed(() => workflow.value?.field ?? '')
  const savedStatus = computed(() =>
    statusField.value
      ? (boundaryCast<string | undefined>(workingCopy.enabled.value ? knownStatus() : readStatus(), 'json') ?? '')
      : '',
  )

  const renderableFields = computed<Record<string, SerializedField>>(() =>
    Object.fromEntries(Object.entries(fields.value).filter(([k]) => !editorOwned.value.includes(k))),
  )

  const partialRead = computed(
    () =>
      mode.value === 'single' &&
      findCollection(schema.value, collection)?.editorRead === true &&
      !capabilities.hasVerb(collection, 'getAny'),
  )
  const hasWriteRight = computed(() => {
    if (partialRead.value || unjudgeable.value) return false
    const writeVerb = mode.value === 'single' ? 'set' : id === 'new' ? 'create' : 'update'
    return capabilities.hasVerb(collection, writeVerb)
  })
  const versionLocked = computed(() => hasWriteRight.value && versionHidden(workingCopy.live.value))
  const canWrite = computed(() => hasWriteRight.value && !versionLocked.value)
  const canRecreate = computed(() => capabilities.hasVerb(collection, mode.value === 'single' ? 'set' : 'create'))
  const canSave = computed(() => {
    if (!canWrite.value) return false
    if (gone.value) return canRecreate.value
    return !stored.value || missingTranslation.value || unsaved.value
  })

  useHistoryShortcuts({
    enabled: () => canWrite.value && !saving.value,
    undo,
    redo,
    reaches: (panel, forward) => {
      const next = peek(forward)
      return next !== undefined && panelChanged(toRaw(values), next, blocksField.value, panel)
    },
  })

  const saveTried = ref(false)
  const addressUntouched = computed(() => {
    void versions.revision.value
    return !saveTried.value && slugKeys.value.every((key) => versions.of(key) === savedVersions.value[key])
  })

  function correctingAddresses<T>(check: () => T): () => T {
    return () => {
      saveTried.value = true
      for (const key of slugKeys.value) if (isBlankAddress(values[key])) writeField(key, '')
      return check()
    }
  }

  function writeField(name: string, value: unknown) {
    values[name] = value
    versions.bump(name)
  }

  function setField(name: string, value: unknown, coalesceAs: string = name) {
    assertFormField(name, fields.value, collection)
    recordHistory(coalesceAs)
    const followEdits = watchEdits()
    values[name] = value
    followEdits([name])
    versions.bump(name)

    if (name in derived.value) following[name] = false
    for (const [target, from] of Object.entries(derived.value)) {
      if (from !== name || !following[target]) continue
      values[target] = addressOf(typeof value === 'string' ? value : '')
      versions.bump(target)
      validateOne(target)
    }
    validateOne(name)

    followNotice()
  }

  function listLabel(address: string): string {
    const [at = '', ...steps] = address.split('/')
    const blocks = boundaryCast<BlockRow[] | undefined>(values[blocksField.value], 'json') ?? []
    const block = at.startsWith(BLOCK_SCOPE_PREFIX)
      ? findInTree(blocks, at.slice(BLOCK_SCOPE_PREFIX.length))?.block
      : undefined
    let inside: Record<string, SerializedField> = block
      ? boundaryCast<Record<string, SerializedField>>(
          useBlocks().blocks.value.find((def) => def.name === block.type)?.fields ?? {},
          'host',
        )
      : fields.value
    let label = ''
    for (const step of steps.slice(0, -1)) {
      const [name = ''] = step.split('#')
      const def = inside[name]
      label = fieldLabel(deps.t, deps.lang?.() ?? 'en', name, def)
      inside =
        boundaryCast<{ fields?: Record<string, SerializedField> } | undefined>(def?.options, 'json')?.fields ?? {}
    }
    return label
  }

  const uploads = useFieldUploads({
    values,
    blocksField: () => blocksField.value,
    memory: rowMemory,
    blockLabel: (block) =>
      resolveLocalized(useBlocks().blocks.value.find((def) => def.name === block.type)?.label, deps.lang?.() ?? 'en') ??
      humanizeFieldName(block.type),
    publishStep: () =>
      workingCopy.enabled.value || (findCollection(schema.value, collection)?.transitions?.length ?? 0) > 0,
    listLabel,
    propsOf: (block) =>
      withPropDefaults(
        block.props ?? {},
        useBlocks().blocks.value.find((def) => def.name === block.type)?.fields ?? {},
      ),
    write: (name, value, step) => ownStep(() => setField(name, value, step)),
  })

  function loadSnapshot(snapshot: Record<string, unknown>): void {
    const next = formValuesOf(snapshot)
    for (const key of fieldKeys()) {
      if (key === statusField.value || !(key in snapshot)) continue
      setField(key, next[key])
      storedNulls.mark(key, snapshot[key] === null)
    }
    uploads.valuesReplaced()
  }

  function goesAsNull(name: string, emptied: ReadonlySet<string>): boolean {
    const field = fields.value[name]
    if (field === undefined || name === statusField.value || slugKeys.value.includes(name)) return false
    if (field.required && !isTextField(field)) return emptied.has(name)
    if (field.localized && newInRow.value) return false
    return storedNulls.holds(name) && isBlank(dropEmpty(values[name]))
  }

  const emptyTranslation: EmptyTranslation = {
    saved: (name) => {
      if (newInRow.value || missingTranslation.value || name === statusField.value || slugKeys.value.includes(name))
        return undefined
      return { value: goesAsNull(name, new Set()) ? null : values[name] }
    },
    fallsBack: (name) => {
      const filled = findCollection(schema.value, collection)?.publicFallback
      return filled === true || (filled?.includes(name) ?? false)
    },
    published: () => {
      if (findCollection(schema.value, collection)?.statusHidden) return undefined
      const flow = workflow.value
      if (flow === undefined) return true
      const served: unknown =
        fields.value[flow.field]?.localized === true ? source.value?.[flow.field] : baseline.value[flow.field]
      return served === flow.live
    },
    unset: (name) =>
      ownStep(() => {
        setField(name, values[name], `translation:unset ${name}`)
        storedNulls.mark(name, true)
      }),
  }

  function bodyFor(dirty: string[]): Record<string, unknown> {
    const keys = writeKeys(dirty, fields.value, newInRow.value)
    const body = buildBody(
      keys,
      values,
      slugKeys.value,
      translatable.value,
      locale.value,
      startPageAt(startPageOf(schema.value, collection), values),
    )
    Object.assign(body, withoutStrays(body, keys, blocksField.value, declared()).values)
    const emptied = new Set(openGaps())
    for (const name of keys) if (goesAsNull(name, emptied)) body[name] = null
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
    equal: sameStored,
    isNull: storedNulls.holds,
    nullDiffers: (name, isNull) => nullCounts(name) && storedNulls.holds(name) !== isNull,
    held: () => kept.texts(),
    loadedUpdatedAt: () => loadedUpdatedAt.value,
    fieldKeys,
    apply: (name, value, isNull) => {
      setField(name, value, 'draft:restore')
      if (isNull !== undefined) storedNulls.mark(name, isNull)
    },
    label: () =>
      recordTitle(fields.value, values) ||
      (resolveLocalized(findCollection(schema.value, collection)?.label?.singular, deps.lang?.() ?? 'en') ??
        humanizeFieldName(collection)),
    describe: async (changed) =>
      readableValues(changed, {
        t: deps.t,
        lang: deps.lang?.() ?? 'en',
        fields: fields.value,
        blocksField: blocksField.value,
        blocks: useBlocks().blocks.value,
        blockTree: values[blocksField.value],
        locale: locale.value,
        searched: schemaStore.schema.value?.search === true,
        titleOf: await knownTitles(
          changed,
          fields.value,
          capabilities.has('listMedia')
            ? (ids) => lookUpMedia(deps.api, capabilities.route('listMedia'), ids, locale.value)
            : undefined,
        ),
      }),
  })

  let inFlight: Record<string, unknown> | null = null
  let sentRows: ReadonlyMap<string, RowMemory> | undefined
  let savedRows: ReadonlyMap<string, RowMemory> | undefined

  function applySaved(saved: Document) {
    const adopted = workingCopy.adopt(saved)
    const record = adopted ?? saved
    setTranslations(record)
    savedRows = inFlight === null ? undefined : sentRows
    rebaseline(record, inFlight)
    kept.saved()
    if (adopted === null) void workingCopy.written(saved).catch(() => {})
    void refreshState()
    draft.afterSave()
  }

  let mounted = true
  onUnmounted(() => {
    mounted = false
  })
  const editorOpen = () => mounted && auth.authenticated.value
  const sessionNotice = computed(() => sessionExpired.value && auth.authenticated.value)

  async function recheckSession(): Promise<void> {
    await auth.checkSession()
    if (!isAccountChanged()) await schemaStore.load()
  }

  function storedHolder(scope: string): Record<string, unknown> | undefined {
    if (!scope.startsWith(BLOCK_SCOPE_PREFIX)) return baseline.value
    const blocks = boundaryCast<BlockRow[] | undefined>(baseline.value[blocksField.value], 'json') ?? []
    return findInTree(blocks, scope.slice(BLOCK_SCOPE_PREFIX.length))?.block.props
  }

  function removeStray({ path }: StrayValue): void {
    const [field = '', ...inside] = path
    const name = String(field)
    const before: unknown = toRaw(values[name])
    const value = withoutParts(before, [inside])
    ownStep(() => {
      setField(name, value, 'content:withoutField')
      if (name !== blocksField.value) rowsStayed(rowMemory, name, { [name]: before }, { [name]: value })
      else
        for (const { id, props } of flattenBlockTree(value) ?? [])
          rowsStayed(
            rowMemory,
            `${BLOCK_SCOPE_PREFIX}${id}`,
            findInTree(boundaryCast<BlockRow[]>(before, 'json'), id)?.block.props ?? {},
            props,
          )
    })
  }

  const blockOrigins = new Map<string, string | null>()
  function blockAdded(id: string, copiedFrom: string | null) {
    blockOrigins.set(id, copiedFrom)
    if (copiedFrom !== null)
      copyRowMemory(rowMemory, `${BLOCK_SCOPE_PREFIX}${copiedFrom}`, `${BLOCK_SCOPE_PREFIX}${id}`)
  }
  const replaced = () => (workingCopy.pageVersion.value === null ? baseline.value : formValuesOf(workingCopy.page()))
  const removedContent = useRemovedContent({
    t: deps.t,
    lang: () => deps.lang?.() ?? 'en',
    ask: useConfirmQuestion(),
    stored,
    baseline,
    values,
    valuesRevision: versions.revision,
    schema: declared,
    blocksField,
    canUndo: () => canUndo.value,
    published: () => (workingCopy.writesCopy(dirtyKeys.value) ? formValuesOf(workingCopy.page()) : null),
    replaced,
    online: (publishing) => publishing || (!workingCopy.writesCopy(dirtyKeys.value) && liveStatusOf(readStatus())),
    keepsVersions: () => canRestoreVersions(deps, collection),
    rowMemory,
    blockOrigins,
    open: () => mounted,
    writtenKeys: () => writtenKeys.value,
    canRestore: (keys, publishing) =>
      canRestoreStored(deps, {
        collection,
        id,
        locale: locale.value,
        kept: schema.value?.revisionsKept,
        adds: publishing ? 2 : 1,
        isStored: (snapshot) => {
          const kept = formValuesOf(snapshot)
          return keys.every((key) => key in snapshot && sameStored(key, kept[key], baseline.value[key]))
        },
      }),
  })
  watch(
    baselineGeneration,
    () => {
      rowsAreStored(rowMemory, storedHolder, savedRows)
      savedRows = undefined
    },
    { flush: 'post' },
  )
  const actions = useEditFormActions({
    beforeWrite: () => patternRulesReady(fields.value, useBlocks().blocks.value),
    noticedFields: () =>
      unshownFields(fields.value, renderableFields.value, blocksField.value).filter((name) =>
        namesRefusal(fields.value[name]),
      ),
    heldPlaces,
    heldCause,
    uploadsLeft: () => (id === 'new' || (gone.value && mode.value === 'multi') ? [] : uploads.running()),
    sayUploadsLeft: uploads.sayLeft,
    replacing: uploads.replacing,
    applyingCopy: () => workingCopy.view.value.applying,
    contentLocales: () => contentLocales.value,
    primaryLocale: () => primaryLocale.value,
    deps,
    statusShown: opts.statusShown === true,
    startPage: () => startPageOf(schema.value, collection),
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
    blockFields,
    contentEqual,
    nullChanged,
    fields,
    placeSchema,
    formError,
    formErrorTone,
    corrected,
    gone,
    sessionExpired,
    errors,
    errorReasons,
    rowErrors,
    blockErrors,
    fieldKeys,
    dirtyKeys: () => sentDirtyKeys.value,
    bodyFor,
    writesCopy: () => workingCopy.writesCopy(sentDirtyKeys.value),
    pageUpdatedAt: () => aloneVersion ?? workingCopy.pageVersion.value,
    versionHidden,
    freshVersion: async () => {
      aloneVersion = await currentVersion()
    },
    copyUpdatedAt: () => (workingCopy.live.value ? null : copyLoad.version.value),
    leavingLive: () => leaving,
    statusAlone: () => alone.value,
    copyRebase: () => (workingCopy.rebasing.value === null ? null : { copyUpdatedAt: workingCopy.rebasing.value }),
    liveRefused: () => keepValuesOnLivePage(),
    setField,
    writeField,
    validateAll: correctingAddresses(validateAll),
    validateBlocksClientSide,
    refusedGaps: correctingAddresses(refusedGaps),
    confirmRemoval: removedContent.confirmRemoval,
    agreedNumber: removedContent.agreedNumber,
    agreeToDelete: removedContent.agreeToDelete,
    onSaved: removedContent.forgetAgreed,
    goneBlocks: removedContent.goneBlocks,
    markGone: removedContent.markGone,
    applySaved,
    loadDelivery,
    snapshotDelivery,
    trackDelivery,
    noteDeliveryToast,
    wasOnline,
    savedStatus: () => savedStatus.value,
    holdGaps: (write, others, here) => gapRefusal.hold(write, !(id === 'new' && !savesLive()), others, here),
    setInFlightSnapshot: (snapshot) => {
      inFlight = snapshot
      if (snapshot !== null) sentRows = new Map(rowMemory)
    },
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
  const markedPointers = computed(() => actions.marks().flatMap(({ place, pointer }) => place ?? pointer ?? []))
  replacingWhile(() => conflict.value !== null)
  replacingWhile(() => copyLoad.conflict.value !== null)
  watch(conflict, (open) => {
    if (open === null) workingCopy.endRebase()
    else if (open.kind === 'overlap' && statusField.value && workingCopy.enabled.value) {
      heard.value = { status: open.stored.row[statusField.value] }
      void loadDelivery()
    }
  })

  const workflowSync = ref(0)

  function withoutStatus(from: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(from).filter(([key]) => key !== statusField.value))
  }

  function planAgainst(record: StoredRecord, from: Record<string, unknown>) {
    return planRebase({
      fieldKeys: fieldKeys().filter((key) => key !== statusField.value),
      baseline: from,
      values: snapshotValues(values),
      stored: record.values,
      blocksField: blocksField.value,
      blockFields: blockFields(),
      locale: locale.value,
      equal: contentEqual,
      ...(from === baseline.value ? { nullChanged } : {}),
    })
  }

  function unsavedValues(): Record<string, unknown> {
    const current = snapshotValues(values)
    return withoutStatus(Object.fromEntries(dirtyKeys.value.map((key) => [key, current[key]])))
  }

  let lastSeen: StoredRecord | null = null

  function noticeMerged(record: StoredRecord, status: string | undefined): void {
    void freshness.notice(record.updatedAt, { merged: true, ...(status === undefined ? {} : { status }) })
  }

  function followLiveness(record: StoredRecord): boolean {
    const current = workflow.value
    if (current === undefined || !workingCopy.enabled.value) return false
    const status = changedStatus(record)
    if ((record.row[current.field] === current.live) === (readStatus() === current.live)) {
      if (status !== undefined) heard.value = { status }
      return false
    }
    if (canRedo.value) {
      if (status !== undefined && record.row[current.field] !== current.live) heard.value = { status }
      return false
    }
    const plan = planAgainst(record, baseline.value)
    if (plan.kind === 'merge') {
      rebaseOnto(record, plan.keep)
      noticeMerged(record, status)
    } else {
      conflict.value = { ...plan, kind: 'overlap', stored: record }
    }
    workflowSync.value += 1
    void loadDelivery()
    return true
  }

  let held: Promise<void> | null = null
  async function holdSaves<T>(work: () => Promise<T>): Promise<T> {
    if (!workingCopy.enabled.value) return work()
    steps += 1
    const beside = !workingCopy.live.value && workingCopy.view.value.pending
    const running = work().then((result) => {
      if (beside && workingCopy.live.value && workingCopy.view.value.pending)
        deps.toast.info(deps.t('workingCopy.notPublished'))
      return result
    })
    const settled = running.then(
      () => {},
      () => {},
    )
    held = settled
    try {
      return await running
    } finally {
      if (held === settled) held = null
    }
  }

  async function sync(): Promise<void> {
    await replacing(() => readBack(true))
  }

  const keepValuesOnLivePage = (): Promise<void> => replacing(keepOnLivePage)

  async function keepOnLivePage(): Promise<void> {
    const page = await readPage()
    if (page === null) return
    const plan = planAgainst(page, baseline.value)
    if (plan.kind === 'merge') {
      rebaseOnto(page, plan.keep)
      formErrorTone.value = 'warning'
      formError.value = { message: deps.t('workingCopy.liveRefused'), fix: deps.t('workingCopy.liveRefused.fix') }
    } else {
      conflict.value = { ...plan, kind: 'overlap', stored: page }
    }
    void loadDelivery()
    workflowSync.value += 1
  }

  const mergeCopyOntoPage = (
    copy: WorkingCopyView,
    sentBase: Record<string, unknown> | null | undefined,
  ): Promise<void> => replacing(() => mergeOntoPage(copy, sentBase))

  async function mergeOntoPage(
    copy: WorkingCopyView,
    sentBase: Record<string, unknown> | null | undefined,
  ): Promise<void> {
    const page = await readPage()
    if (page === null) {
      await reload()
      formErrorTone.value = 'warning'
      formError.value = {
        message: deps.t('workingCopy.applyPageChanged'),
        fix: deps.t('workingCopy.applyPageChanged.fix'),
      }
      return
    }
    const base = sentBase ?? (await workingCopy.baseSnapshot(copy))
    const began = base ?? page.row
    const live = page.row[statusField.value] === workflow.value?.live
    const plan = planCopyMerge({
      fieldKeys: fieldKeys().filter((key) => key !== statusField.value),
      baseline: base ? formValuesOf(base) : null,
      values: snapshotValues(values),
      stored: page.values,
      blocksField: blocksField.value,
      blockFields: blockFields(),
      locale: locale.value,
      equal: contentEqual,
      nullChanged: (name) => nullCounts(name) && name in began && storedNulls.holds(name) !== (began[name] === null),
    })
    workingCopy.startRebase(copy)
    workflowSync.value += 1
    void loadDelivery()
    if (plan.kind === 'merge' && live) {
      rebaseOnto(page, plan.keep)
      await submit()
      return
    }
    if (!live) {
      rebaseOnto(page, withoutStatus(snapshotValues(values)))
      copyLoad.holds(copy.updatedAt)
    }
    conflict.value =
      plan.kind === 'merge'
        ? { kind: 'overlap', stored: page, keep: plan.keep, fields: [], blocks: false }
        : { ...plan, kind: 'overlap', stored: page }
  }

  async function currentVersion(): Promise<number | null> {
    try {
      return (await readPage())?.updatedAt ?? null
    } catch {
      return null
    }
  }

  const refused = (): Promise<SubmitResult> => Promise.resolve({ ok: false })
  const recreate = (): Promise<SubmitResult> => (canRecreate.value ? actions.recreate() : refused())
  function takeStored(): void {
    const before = loadedUpdatedAt.value
    const nulls = fieldKeys().filter(storedNulls.holds)
    const dropped = actions.takeStored()
    copyLoad.forget()
    if (dropped)
      draft.keep(
        dropped,
        before,
        nulls.filter((name) => name in dropped),
      )
  }
  const submit = (publishing = false): Promise<SubmitResult> => {
    if (!canWrite.value) return refused()
    if (gone.value) return recreate()
    const beside = workingCopy.enabled.value && !workingCopy.live.value && workingCopy.view.value.pending
    if (!beside) return actions.submit(publishing)
    return holdSaves(async () => {
      const result = await actions.submit(publishing)
      if (result.ok && workingCopy.live.value) await sync().catch(() => {})
      return result
    })
  }
  const leavesLive = (next: string): boolean => workingCopy.live.value && next !== workflow.value?.live

  type StepAnswer = 'run' | 'without' | 'cancel'
  const question = shallowRef<{ request: WorkflowDialogRequest; answer: (answer: StepAnswer) => void } | null>(null)
  function ask(refused?: SaveRefusal): Promise<StepAnswer> {
    question.value?.answer('cancel')
    const request: WorkflowDialogRequest = {
      kind: 'run',
      action: deps.t('common.unpublish'),
      verb: 'unpublish',
      comment: 'none',
      ...(workingCopy.live.value ? { takesOffline: true } : {}),
      ...(workingCopy.view.value.pending ? { keepsCopy: true } : {}),
      ...(dirty.value ? { savesToCopy: true } : {}),
      ...(refused === undefined ? {} : { refused }),
    }
    return new Promise((resolve) => {
      question.value = {
        request,
        answer: (answer) => {
          question.value = null
          resolve(answer)
        },
      }
    })
  }
  onUnmounted(() => question.value?.answer('cancel'))

  function takeRefusal(): SaveRefusal {
    const said = formError.value
    const refusal: SaveRefusal =
      said === ''
        ? { text: deps.t(conflict.value === null ? 'workflow.saveRefused' : 'editor.conflictOverlap'), tone: 'warning' }
        : { text: withoutLinks(said), tone: formErrorTone.value }
    actions.dismissConflict()
    actions.dismissFailureToasts()
    formError.value = ''
    return refusal
  }

  async function changeStatus(next: string, withoutInput = false): Promise<SubmitResult> {
    const out = leavesLive(next)
    return holdSaves(async () => {
      stepping.value = next
      leaving = out
      alone.value = withoutInput
      try {
        if (withoutInput) aloneVersion = await currentVersion()
        const quiet = uploads.running().length > 0
        const result = await actions.setStatus(next)
        if (result.ok && withoutInput) await reload()
        if (result.ok && out && !quiet) deps.toast.success(deps.t('editor.unpublished'))
        if (result.ok && next === workflow.value?.live) await sync().catch(() => {})
        return result
      } finally {
        leaving = false
        alone.value = false
        aloneVersion = null
        stepping.value = null
      }
    })
  }

  async function setStatus(next: string): Promise<SubmitResult> {
    if (!canWrite.value) return refused()
    if (!workingCopy.enabled.value) return actions.setStatus(next)
    if (leavesLive(next) && (unsaved.value || workingCopy.view.value.pending)) {
      if ((await ask()) === 'cancel') return { ok: false }
      const before: SubmitResult = unsaved.value ? await submit() : { ok: true, record: null }
      if (!before.ok) {
        if (before.declined) return before
        if ((await ask(takeRefusal())) !== 'without') return { ok: false }
        return changeStatus(next, true)
      }
    }
    return changeStatus(next)
  }

  async function applyWorkingCopy(): Promise<boolean> {
    actions.port().clearErrors()
    if (!refuseEmpty()) {
      const paths = emptyPlaces()
      const named = [[{ paths, total: paths.length }], values, placeSchema(), deps.lang?.() ?? 'en', deps.t] as const
      formErrorTone.value = 'warning'
      formError.value = incompleteNotice(deps.t, { lead: 'editor.notApplied', online: true }, gapList(...named), {
        paths,
        blocksField: blocksField.value,
      })
      gapRefusal.hold({ lead: 'editor.notApplied', online: true }, true)
      revealError()
      return false
    }
    try {
      return await workingCopy.apply()
    } catch (e) {
      showApplyFailure(deps, actions.port(), toApiFailure(e))
      revealError()
      return false
    }
  }

  const copyEqual = computed(() => {
    const copy = workingCopy.copy.value
    if (copy === null || workingCopy.live.value || copy === workingCopy.superseded.value) return false
    const theirs = formValuesOf(copy.snapshot)
    return fieldKeys()
      .filter((key) => key !== statusField.value && key in copy.snapshot)
      .every(
        (key) =>
          sameStored(key, theirs[key], baseline.value[key]) &&
          !(nullCounts(key) && (copy.snapshot[key] === null) !== storedNulls.stored(key)),
      )
  })

  const publishedElsewhere = computed(() => {
    const open = conflict.value
    const current = workflow.value
    if (open?.kind !== 'overlap' || current === undefined || !workingCopy.enabled.value) return null
    return readStatus() !== current.live && open.stored.row[current.field] === current.live ? open.stored : null
  })

  const ready = init().then(() => draft.begin())

  const liveStatusOf = (status: unknown): boolean =>
    workflow.value === undefined || typeof status !== 'string' || status === workflow.value.live

  async function followReload(): Promise<void> {
    if (!hasDelivery.value) return reload()
    await followChange(async () => {
      await reload()
      return {
        savedAt: workingCopy.pageVersion.value ?? loadedUpdatedAt.value,
        withdrawing: !liveStatusOf(readStatus()),
      }
    })
  }

  async function followDelivery(record: (Document & { _events?: EventRelayStatus }) | null): Promise<void> {
    const events = record?._events
    await followWrite(
      {
        deliveryEnabled: deliveryEnabled.value,
        hasDelivery: hasDelivery.value,
        workflow: () => workflow.value,
        loadDelivery,
        trackDelivery,
      },
      record,
      events,
    )
    if (hasDelivery.value && ownDeliveryStatus(events) === 'error')
      deps.toast.error(
        deliveryFailedText(
          deps.t,
          isWithdrawn(workflow.value, record) && wasOnline(),
          deps.capabilities.has('publishAllPages'),
        ),
        RETRY_TOAST_MS,
      )
  }

  let followedOutside = ''
  const freshness = useEditFormFreshness({
    replacing,
    failure: (error) => {
      if (mode.value === 'multi' && apiErrorCode(error) === 'NOT_FOUND') {
        actions.port().showConflict({ kind: 'gone' })
        return null
      }
      const shown = apiErrorDisplay(deps.t, error, deps.t('editor.storedChangeFailed'))
      return withOwnFix(shown, toApiError(error), deps.t('editor.storedChangeFailed.fix'))
    },
    enabled: () =>
      id !== 'new' && stored.value && loadedUpdatedAt.value !== null && !saving.value && conflict.value === null,
    dirty: () => hasUnsavedInput(),
    hasSteps: () => canUndo.value || canRedo.value,
    loadedUpdatedAt: () => loadedUpdatedAt.value,
    fieldKeys,
    locale: () => locale.value,
    baseline: () => baseline.value,
    equal: contentEqual,
    readStored: () => readStored(true),
    apply: (record) => {
      formError.value = ''
      rebaseValuesOnto(record, {})
    },
    follow: followLiveness,
    epoch: () => baselineGeneration.value + steps,
    entryMoved: (record) => {
      lastSeen = record
      return workingCopy.moved(record.row)
    },
    statusChange: changedStatus,
    changed: (record) => {
      const status = workflow.value === undefined ? undefined : record.row[workflow.value.field]
      if (status !== readStatus()) workflowSync.value += 1
      const version = `${record.updatedAt}:${String(workingCopy.pageStamp(record.row))}`
      if (!hasDelivery.value || version === followedOutside) return
      followedOutside = version
      void followChange(() => Promise.resolve({ savedAt: record.updatedAt, withdrawing: !liveStatusOf(status) }))
    },
    adopt: (updatedAt) => {
      loadedUpdatedAt.value = updatedAt
      if (lastSeen?.updatedAt !== updatedAt) return
      storedNulls.read(lastSeen.row)
      workingCopy.commit(lastSeen.row)
      unreadView.value = ''
    },
    reload: async () => {
      formError.value = ''
      await discardAndReload()
    },
    confirmDiscard: async () =>
      !hasUnsavedInput() ||
      (await askDiscard(changesQuestion(deps.t, recordTitle(fields.value, values) || undefined, leaveText()))),
    author: () => headAuthor(deps, collection, id, locale.value),
  })
  watch(conflict, (open) => {
    if (open) freshness.dismiss()
  })

  const newerStoredAt = ref<number | null>(null)
  watch(freshness.change, (change) => {
    if (change && !change.reloaded && !change.merged)
      newerStoredAt.value = Math.max(newerStoredAt.value ?? 0, change.at)
  })
  const behind = computed(() => newerStoredAt.value !== null && (loadedUpdatedAt.value ?? 0) < newerStoredAt.value)

  function dismissConflict(): void {
    const open = conflict.value
    actions.dismissConflict()
    if (open?.kind !== 'overlap') return
    formError.value = ''
    const status = changedStatus(open.stored)
    void freshness.notice(open.stored.updatedAt, status === undefined ? {} : { status })
  }

  replacingWhile(() => workingCopy.discardOpen.value)
  return {
    emptyTranslation,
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
    deliveryFailure,
    deliveryWait,
    translations,
    stored: storedLocales,
    primaryTitle,
    source,
    sourceFailure,
    retrySource,
    staleByLocale,
    currentStale,
    applyState,
    missingTranslation,
    notStored: computed(() => !stored.value || missingTranslation.value),
    copySourceLocales,
    copySourceDefault,
    showCopyTranslation,
    copyTranslation: (source: string, confirmed: boolean | (() => Promise<boolean>)) =>
      replacing(async () => {
        const yes = typeof confirmed === 'function' ? await confirmed() : confirmed
        if (!yes) return false
        const done = await copyTranslation(source, yes)
        uploads.valuesReplaced()
        return done
      }),
    blocksEnabled,
    blocksField,
    editorType,
    workflow,
    values,
    valuesRevision: versions.revision,
    errors,
    errorReasons,
    gaps,
    quiet,
    blockErrors,
    rowErrors,
    following,
    formError,
    formErrorTone,
    corrected,
    unreadView,
    sessionNotice,
    dirty,
    hasUnsavedInput,
    leaveText,
    canSave,
    canWrite,
    partialRead,
    versionLocked,
    savedStatus,
    savedValues: baseline,
    baselineGeneration,
    draftOffer: draft.offer,
    restoreDraft: draft.restore,
    discardDraft: draft.discard,
    /** A save runs, or waits for what its question has to say. */
    saving: computed(() => saving.value || removedContent.reading.value),
    /** The fields take no input while the form is written. */
    locked: saving,
    ready,
    unjudgeable,
    setField,
    ownStep,
    validateAll,
    markInvalid,
    kept,
    uploads,
    rowMemory,
    blockAdded,
    limitBlocks,
    limitPlaces,
    placeSchema,
    writtenKeys,
    keepsMissing: (name: string, id: string) => workingCopy.writesCopy(sentDirtyKeys.value) || replaced()[name] === id,
    addressUntouched,
    leaveField,
    limitBlocked,
    markedPointers,
    refusedGone: removedContent.refusedGone,
    goneBlocks: removedContent.goneBlocks,
    blockReveal,
    revealLimitBlock,
    showBlock,
    followRetry,
    recheckDelivery,
    submit,
    setStatus,
    reload,
    followReload,
    snapshotDelivery,
    followDelivery,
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
    removedFrom: removedContent.removedFrom,
    strays: removedContent.strays,
    missing: { parts: removedContent.missing, stored: baseline, undoable: removedContent.undoable },
    strayTitle: removedContent.titleOf,
    strayCopyName: removedContent.copyNameOf,
    removeStray,
    cleaned: removedContent.cleaned,
    workingCopy: computed(() => ({
      ...workingCopy.view.value,
      loaded: copyLoad.version.value !== null,
      equal: copyEqual.value,
    })),
    copyLoad,
    question,
    workflowSync,
    mergingCopy: computed(() => {
      if (workingCopy.rebasing.value !== null) return workingCopy.live.value ? ('live' as const) : ('offline' as const)
      return publishedElsewhere.value === null ? null : ('published' as const)
    }),
    storedIsCopy: computed(
      () => publishedElsewhere.value !== null && workingCopy.holdsCopy(publishedElsewhere.value.row),
    ),
    applyWorkingCopy,
    discardWorkingCopy: workingCopy.discard,
    discardOpen: workingCopy.discardOpen,
    askDiscardWorkingCopy: workingCopy.askDiscard,
    loadSnapshot,
    sync,
    holdSaves,
    heldSaves: () => held,
    leavesLive,
    takeRefusal,
    currentVersion,
    stepping,
    pageUpdatedAt: computed(() =>
      versionHidden(false) ? null : (workingCopy.pageVersion.value ?? loadedUpdatedAt.value ?? undefined),
    ),
    statusNow: computed(() => {
      const open = conflict.value
      return open?.kind === 'overlap' && !open.status ? changedStatus(open.stored) : undefined
    }),
    writesWorkingCopy: computed(() =>
      stepping.value === null ? workingCopy.writesCopy(dirtyKeys.value) : workingCopy.live.value,
    ),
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
    restores,
    canUndo,
    canRedo,
  }
}
