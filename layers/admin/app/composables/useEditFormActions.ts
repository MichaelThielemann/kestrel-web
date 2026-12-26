import { blockPointers } from '../utils/gap-marks'
import { documentReferences, referencePlace } from '../utils/document-references'
import type { UploadRef } from './useUploadOutcomes'
import { findInTree } from '../utils/block-tree'
import { listedPlaces, problemPlaces } from '../utils/gap-places'
import { fieldLabel } from '../utils/field-label'
import { fixApart } from '../utils/media-type-text'
import { rowProblems } from '../utils/row-errors'
import { onePerPlace } from '../utils/one-per-place'
import { useBlocks } from '#kestrel-admin/composables/useBlocks'
import { toRaw, type ComputedRef, type Ref } from 'vue'
import { boundaryCast } from '#kestrel/cast'
import type { FieldDef, SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import type { Document } from '#kestrel-admin/types/api'
import { rowTitle } from '../utils/row-title'
import { resolveLocalized } from '../utils/localized'
import { humanizeFieldName } from '../utils/humanize'
import { blocksOf, snapshotValues, startPageAt, toSubmitResult, type StartPage, type SubmitResult } from '../utils/edit-form'
import { copyTranslation as copyTranslationAction, saveRecord, setStatus as setStatusAction } from '../actions/editor'
import { toastUnexpected } from '../actions/steps/notify'
import type { ActionResult } from '#kestrel-core/app/utils/actions'
import type { ActionDeps, EditFormPort, SaveOutcome } from '../actions/types'
import type { BlockErrors, RowErrors } from './useEditFormValidation'
import type { DisplayText } from '../utils/display-text'
import { mergedBlockValues, ownVersionOver, planRebase, type SaveConflict, type StoredRecord } from '../utils/save-conflict'
import { runAction } from '#kestrel-core/app/utils/actions'
import type { KeptReason } from '../utils/block-merge'
import type { BlockFieldsByType } from '../utils/revision-normalize'

function rowLabelOf(field: SerializedField | undefined, rows: unknown, index: number): string {
  const row: unknown = Array.isArray(rows) ? rows[index] : undefined
  if (field === undefined || typeof row !== 'object' || row === null) return ''
  const subFields = boundaryCast<Record<string, FieldDef> | undefined>(field.options?.fields, 'json')
  return rowTitle(subFields ?? {}, boundaryCast<Record<string, unknown>>(row, 'json'))
}

export interface UseEditFormActionsOptions {
  /** The places of the held input in the page's own fields and rows. */
  heldPlaces: () => { pointer: string; cause: string }[]
  heldCause: (id: string, field: string, path: readonly string[]) => string | undefined
  deps: ActionDeps
  statusShown: boolean
  startPage: () => StartPage | undefined
  collection: string
  id: string
  mode: Ref<'multi' | 'single'>
  deliveryEnabled: ComputedRef<boolean>
  hasDelivery: ComputedRef<boolean>
  workflow: Ref<Workflow | undefined>
  statusField: ComputedRef<string>
  values: Record<string, unknown>
  saving: Ref<boolean>
  blocksField: ComputedRef<string>
  blockFields: () => BlockFieldsByType
  fields: Ref<Record<string, SerializedField>>
  formError: Ref<DisplayText>
  formErrorTone: Ref<'error' | 'warning'>
  /** Set once a save found the record deleted meanwhile, until it is created again. */
  gone: Ref<boolean>
  sessionExpired: Ref<boolean>
  errors: Record<string, string>
  errorReasons: Record<string, string>
  rowErrors: RowErrors
  blockErrors: Ref<BlockErrors>
  fieldKeys: () => string[]
  dirtyKeys: () => string[]
  bodyFor: (dirty: string[]) => Record<string, unknown>
  copyUpdatedAt?: () => number | null
  leavingLive?: () => boolean
  statusAlone?: () => boolean
  freshVersion?: () => Promise<void>
  writesCopy?: () => boolean
  pageUpdatedAt?: () => number | null
  copyRebase?: () => { copyUpdatedAt: number } | null
  liveRefused?: () => Promise<void>
  setField: (name: string, value: unknown) => void
  writeField: (name: string, value: unknown) => void
  validateAll: () => boolean
  validateBlocksClientSide: () => boolean
  refusedGaps: () => string[]
  limitBlocked: Ref<boolean>
  applySaved: (record: Document) => void
  loadDelivery: () => Promise<void>
  snapshotDelivery: EditFormPort['snapshotDelivery']
  trackDelivery: EditFormPort['trackDelivery']
  noteDeliveryToast: EditFormPort['noteDeliveryToast']
  wasOnline: EditFormPort['wasOnline']
  savedStatus: NonNullable<EditFormPort['savedStatus']>
  holdGaps: NonNullable<EditFormPort['holdGaps']>
  setInFlightSnapshot: (snapshot: Record<string, unknown> | null) => void
  onTranslationCopied: () => void
  recheckSession: () => Promise<void>
  editorOpen: () => boolean
  uploadsLeft?: () => readonly UploadRef[]
  sayUploadsLeft?: (uploads: readonly UploadRef[], how: { published: boolean, merged: boolean }) => void
  replacing?: () => () => void
  toasts: { warning: (message: string) => number, dismiss: (id: number) => void }
  locale: Ref<string>
  contentLocales: () => readonly string[]
  baseline: Ref<Record<string, unknown>>
  loadedUpdatedAt: Ref<number | null>
  readStored: () => Promise<StoredRecord | null>
  rebaseOnto: (stored: StoredRecord, keep: Record<string, unknown>) => void
  applyingCopy?: EditFormPort['applyingCopy']
}

export function useEditFormActions(opts: UseEditFormActionsOptions) {
  const {
    deps, collection, id, mode, deliveryEnabled, hasDelivery, workflow, statusField, values, saving, blocksField, blockFields,
    fields, formError, formErrorTone, gone, sessionExpired, errors, errorReasons, rowErrors, blockErrors, fieldKeys, dirtyKeys, bodyFor, setField, writeField,
    validateAll, validateBlocksClientSide, refusedGaps, limitBlocked, applySaved, loadDelivery, snapshotDelivery, trackDelivery, noteDeliveryToast, wasOnline, savedStatus, holdGaps, setInFlightSnapshot, onTranslationCopied, recheckSession,
    editorOpen, toasts, locale, baseline, loadedUpdatedAt, readStored, rebaseOnto,
  } = opts

  let unanswered: Record<string, unknown> | null = null
  watch([baseline, loadedUpdatedAt], () => { unanswered = null }, { flush: 'sync' })
  const conflict = shallowRef<SaveConflict | null>(null)
  const keptBlocks = shallowRef<ReadonlyMap<string, KeptReason>>(new Map())

  let revealErrorFn: (() => void) | null = null
  const revealMovesFn = shallowRef<(() => boolean) | null>(null)
  const revealMoves = computed(() => revealMovesFn.value?.() ?? false)

  function registerRevealError(fn: () => void, moves: () => boolean) {
    revealErrorFn = fn
    revealMovesFn.value = moves
  }

  function revealError() {
    revealErrorFn?.()
  }

  function markedFields() {
    const labelOf = (name: string) => (name === blocksField.value ? deps.t('editor.conflictBlocks') : fieldLabel(deps.t, deps.lang?.() ?? 'en', name, fields.value[name]))
    const marked = Object.entries(errors).flatMap(([name, cause]) => (cause ? [{ label: labelOf(name), pointer: `/${name}`, cause }] : []))
    const { problems, fix } = fixApart(deps.t, onePerPlace(marked, opts.heldPlaces()))
    return { ...listedPlaces(problems), ...(fix === undefined ? {} : { fix }) }
  }

  let followed: { shown: DisplayText, build: (blocks: number) => DisplayText } | null = null

  function followHeld(): void {
    if (!followed || toRaw(formError.value) !== followed.shown) {
      followed = null
      return
    }
    const marked = Object.values(errors).some(Boolean) || blockErrors.value.size > 0 || Object.keys(rowErrors).length > 0 || opts.heldPlaces().length > 0
    formError.value = marked ? followed.build(blockErrors.value.size) : ''
    followed.shown = toRaw(formError.value)
  }

  function markedProblems() {
    const blocks = blocksOf(values, blocksField.value)
    const at = (ids: Iterable<string>) => blockPointers(blocks, new Set(ids))
    const order = at(blockErrors.value.keys())
    const marked = [...blockErrors.value].sort(([a], [b]) => order.indexOf(at([a])[0] ?? '') - order.indexOf(at([b])[0] ?? ''))
    const defs = useBlocks().blocks.value
    const problems = marked.flatMap(([id, marks]) => {
      const block = `/${blocksField.value}${at([id])[0] ?? ''}`
      return marks.map((mark) => {
        if (mark.field === undefined || mark.alias) return { pointer: block, cause: mark.message }
        const cause = opts.heldCause(id, mark.field, mark.path ?? []) ?? mark.message
        const type = findInTree(blocks, id)?.block.type
        const field = defs.find((def) => def.name === type)?.fields[mark.field]
        const rows = field?.type === 'repeater' ? mark.path ?? [] : []
        return { pointer: [block, 'props', mark.field, ...rows].join('/'), cause }
      })
    })
    const { problems: causes, fix } = fixApart(deps.t, onePerPlace(problems))
    return { ...problemPlaces(causes, values, { fields: fields.value, blocks: defs }, deps.lang?.() ?? 'en', deps.t), fix }
  }

  function markedRows() {
    const held = opts.heldPlaces().filter(({ pointer }) => pointer.lastIndexOf('/') > 0)
    const marked = Object.entries(rowErrors).flatMap(([name, rows]) => rowProblems(`/${name}`, rows))
    const unmarked = held.filter(({ pointer }) => !marked.some((problem) => problem.pointer === pointer))
    const rows = onePerPlace([...marked, ...unmarked], held)
    const { problems, fix } = fixApart(deps.t, rows)
    const count = new Set(rows.map(({ pointer }) => pointer.split('/').slice(0, 3).join('/'))).size
    return { count, ...problemPlaces(problems, values, { fields: fields.value, blocks: useBlocks().blocks.value }, deps.lang?.() ?? 'en', deps.t), ...(fix === undefined ? {} : { fix }) }
  }

  function placeOfReference(name: string) {
    const document = { fields: fields.value, values, blocksField: blocksField.value, blocks: [] }
    const held = documentReferences(document).find(({ pointer }) => pointer === `/${name}`)
    return held && referencePlace(held, document, deps.lang?.() ?? 'en', deps.t)
  }

  function port(): EditFormPort {
    let left: readonly UploadRef[] = []
    return {
      uploadsLeft: () => left,
      sayUploadsLeft: (how) => opts.sayUploadsLeft?.(left, how),
      replacing: () => opts.replacing?.() ?? (() => {}),
      collection,
      id,
      statusShown: opts.statusShown,
      mode: mode.value,
      deliveryEnabled: deliveryEnabled.value,
      hasDelivery: hasDelivery.value,
      workflow: () => workflow.value,
      status: () => (statusField.value ? boundaryCast<string | undefined>(values[statusField.value], 'json') ?? '' : ''),
      saving: () => saving.value,
      blocksField: () => blocksField.value,
      rowLabel: (name, index) => rowLabelOf(fields.value[name], values[name], index),
      fieldKeys,
      fieldLabel: (name) => resolveLocalized(fields.value[name]?.label, deps.lang?.() ?? 'en') ?? humanizeFieldName(name),
      locales: () => ({ locale: locale.value, locales: opts.contentLocales() }),
      dirtyKeys: () => dirtyKeys(),
      bodyFor: (keys) => {
        left = opts.uploadsLeft?.() ?? []
        return bodyFor(keys)
      },
      ...(opts.writesCopy === undefined ? {} : { writesCopy: opts.writesCopy }),
      ...(opts.copyUpdatedAt === undefined ? {} : { copyUpdatedAt: opts.copyUpdatedAt }),
      ...(opts.leavingLive === undefined ? {} : { leavingLive: opts.leavingLive }),
      ...(opts.statusAlone === undefined ? {} : { statusAlone: opts.statusAlone }),
      ...(opts.freshVersion === undefined ? {} : { freshVersion: opts.freshVersion }),
      ...(opts.pageUpdatedAt === undefined ? {} : { pageUpdatedAt: opts.pageUpdatedAt }),
      ...(opts.copyRebase === undefined ? {} : { copyRebase: opts.copyRebase }),
      ...(opts.liveRefused === undefined ? {} : { liveRefused: opts.liveRefused }),
      ...(opts.applyingCopy === undefined ? {} : { applyingCopy: opts.applyingCopy }),
      blocks: () => blocksOf(values, blocksField.value),
      gapSchema: () => ({ fields: fields.value, blocks: useBlocks().blocks.value }),
      referencePlace: placeOfReference,
      values: () => values,
      markedBlockPlaces: markedProblems,
      markedFields,
      namesStartPage: () => {
        const home = startPageAt(opts.startPage(), values)
        return home !== undefined && !values[home.field]
      },
      markedRows,
      followNotice: (build) => {
        followed = { shown: toRaw(formError.value), build }
      },
      refusedGaps,
      formError: () => formError.value,
      formErrorTone: () => formErrorTone.value,
      setField: (name, value) => setField(name, value),
      writeField,
      clearErrors: () => {
        formError.value = ''
        for (const k of Object.keys(errors)) Reflect.deleteProperty(errors, k)
        for (const k of Object.keys(errorReasons)) Reflect.deleteProperty(errorReasons, k)
        for (const k of Object.keys(rowErrors)) Reflect.deleteProperty(rowErrors, k)
      },
      setFieldError: (name, message, reason) => {
        errors[name] = message
        if (reason === undefined) Reflect.deleteProperty(errorReasons, name)
        else errorReasons[name] = reason
      },
      setRowErrors: (field, map) => {
        rowErrors[field] = map
      },
      setBlockErrors: (map) => {
        blockErrors.value = map
      },
      setFormError: (message, tone = 'error') => {
        formError.value = message
        formErrorTone.value = tone
        if (message) sessionExpired.value = false
      },
      setSessionExpired: (on) => {
        sessionExpired.value = on
      },
      sessionExpired: () => sessionExpired.value && editorOpen(),
      setSaving: (on) => {
        saving.value = on
        setInFlightSnapshot(on ? snapshotValues(values) : null)
      },
      validateAll,
      validateBlocks: () => {
        validateBlocksClientSide()
        return blockErrors.value.size
      },
      limitsBlock: () => limitBlocked.value,
      marksInput: () => limitBlocked.value || Object.values(errors).some(Boolean) || Object.values(rowErrors).some((rows) => Object.keys(rows).length > 0) || blockErrors.value.size > 0,
      applySaved,
      loadDelivery,
      snapshotDelivery,
      trackDelivery,
      noteDeliveryToast,
      wasOnline,
      savedStatus,
      holdGaps,
      revealError,
      expectedUpdatedAt: () => loadedUpdatedAt.value,
      readStored,
      noteUnanswered: () => { unanswered = snapshotValues(values) },
      rebasePlan: (stored, options) => planRebase({
        sent: unanswered,
        fieldKeys: fieldKeys(),
        baseline: baseline.value,
        values: snapshotValues(values),
        stored: stored.values,
        blocksField: blocksField.value,
        blockFields: blockFields(),
        locale: locale.value,
        ...(statusField.value ? { status: { field: statusField.value, publishing: options?.publishing === true } } : {}),
      }),
      rebaseOnto,
      showConflict: (next) => {
        conflict.value = next
        if (next.kind === 'gone') gone.value = true
      },
    }
  }

  let sessionToast: number | null = null
  const failureToasts = new Set<number>()
  const tracked = (id: unknown): unknown => {
    if (typeof id === 'number') failureToasts.add(id)
    return id
  }
  const { warning } = deps.toast
  const trackedDeps: ActionDeps = {
    ...deps,
    toast: {
      ...deps.toast,
      error: (message, timeout) => tracked(deps.toast.error(message, timeout)),
      ...(warning === undefined ? {} : { warning: (message, timeout) => tracked(warning(message, timeout)) }),
    },
  }

  function dismissFailureToasts() {
    for (const id of failureToasts) toasts.dismiss(id)
    failureToasts.clear()
  }

  function dismissSessionToast() {
    if (sessionToast !== null) toasts.dismiss(sessionToast)
    sessionToast = null
  }

  async function write(run: () => Promise<ActionResult<SaveOutcome>>): Promise<SubmitResult> {
    const afterExpiry = sessionExpired.value
    dismissFailureToasts()
    const result = await run()
    toastUnexpected(deps, result)
    dismissSessionToast()
    if (!result.ok && sessionExpired.value && editorOpen()) sessionToast = toasts.warning(deps.t('error.sessionExpiredShort'))
    if (result.ok && afterExpiry) void recheckSession()
    return toSubmitResult(result)
  }

  async function submit(): Promise<SubmitResult> {
    const result = await write(() => runAction(saveRecord, { deps: trackedDeps, form: port() }))
    if (result.ok && keptBlocks.value.size) keptBlocks.value = new Map()
    return result
  }

  let statusBeforeConflict: { field: string, value: string } | null = null

  async function setStatus(next: string): Promise<SubmitResult> {
    const form = port()
    const previousStatus = form.status()
    const result = await write(() => runAction(setStatusAction, { deps: trackedDeps, form, status: next, previousStatus }))
    statusBeforeConflict = conflict.value?.kind === 'overlap' && statusField.value ? { field: statusField.value, value: previousStatus } : null
    return result
  }

  function forgetPendingStatus(): { field: string, value: string } | null {
    const pending = statusBeforeConflict
    statusBeforeConflict = null
    return pending
  }

  async function copyTranslation(source: string, confirmed: boolean): Promise<boolean> {
    const result = await runAction(copyTranslationAction, { deps, form: port(), fields: fields.value, startPage: opts.startPage(), source, confirmed })
    toastUnexpected(deps, result)
    if (result.ok) onTranslationCopied()
    return result.ok
  }

  async function resolveOverlap(mine: readonly string[], mineBlocks: readonly string[] = []): Promise<SubmitResult> {
    const open = conflict.value
    if (open?.kind !== 'overlap' || open.blocks) return { ok: false }
    forgetPendingStatus()
    const own = snapshotValues(values)
    const merged = open.blockChoices
      ? mergedBlockValues(open.blockChoices.resolve(new Set(mineBlocks)), { fieldKeys: fieldKeys(), stored: open.stored.values, blocksField: blocksField.value, locale: locale.value })
      : {}
    rebaseOnto(open.stored, { ...open.keep, ...Object.fromEntries(mine.map((name) => [name, own[name]])), ...merged })
    const result = await submit()
    if (result.ok && open.blockChoices?.kept.length) keptBlocks.value = new Map(open.blockChoices.kept.map((entry) => [entry.id, entry.reason]))
    if (conflict.value === open) conflict.value = null
    return result
  }

  function takeStored(): Record<string, unknown> | null {
    const open = conflict.value
    if (open?.kind !== 'overlap') return null
    const own = snapshotValues(values)
    const pending = forgetPendingStatus()
    const keep = { ...open.keep }
    if (pending) Reflect.deleteProperty(keep, pending.field)
    const dropped = Object.fromEntries(dirtyKeys().filter((key) => !(key in keep) && key !== pending?.field).map((key) => [key, own[key]]))
    conflict.value = null
    keptBlocks.value = new Map()
    rebaseOnto(open.stored, keep)
    return dropped
  }

  async function saveMine(): Promise<SubmitResult> {
    const open = conflict.value
    if (open?.kind !== 'overlap') return { ok: false }
    forgetPendingStatus()
    rebaseOnto(open.stored, ownVersionOver(open, snapshotValues(values), blocksField.value, locale.value))
    const result = await submit()
    if (conflict.value === open) conflict.value = null
    return result
  }

  async function recreate(): Promise<SubmitResult> {
    const open = conflict.value
    const form: EditFormPort = { ...port(), id: mode.value === 'multi' ? 'new' : id, expectedUpdatedAt: () => null }
    const result = await write(() => runAction(saveRecord, { deps: trackedDeps, form, recreate: true }))
    if (result.ok) gone.value = false
    if (conflict.value === open) conflict.value = null
    return result
  }

  function dismissConflict(): void {
    conflict.value = null
    const pending = forgetPendingStatus()
    if (pending) writeField(pending.field, pending.value)
  }

  return { dismissFailureToasts, submit, setStatus, copyTranslation, revealError, revealMoves, registerRevealError, conflict, keptBlocks, resolveOverlap, takeStored, saveMine, recreate, dismissConflict, followHeld, port }
}
