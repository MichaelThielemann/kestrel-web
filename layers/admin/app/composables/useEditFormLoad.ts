import { shallowRef } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { LayoutNode, SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { editorOwnedFields, findCollection, startPageOf } from '#kestrel-admin/utils/collections'
import { mergeInFlightEdits, slugFromWire, snapshotValues, valuesEqual } from '../utils/edit-form'
import type { ActionDeps } from '../actions/types'
import type { StoredRecord } from '../utils/save-conflict'
import { storedValues } from '../utils/stored-values'
import { boundaryCast } from '#kestrel/cast'
import type { BlockErrors, RowErrors } from './useEditFormValidation'
import type { StoredNulls } from './useStoredNulls'
import type { ValueVersions, ValueVersionsHandle } from './useValueVersions'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'

export interface UseEditFormLoadOptions {
  deps: ActionDeps
  /** What has to be there before a form with these fields judges its values; `null` where nothing has. */
  prepare?: (fields: Record<string, SerializedField>) => Promise<void> | null
  schema: Ref<AdminSchema | null>
  collection: string
  id: string
  locale: Ref<string>
  primaryLocale: Ref<string>
  values: Record<string, unknown>
  versions: ValueVersionsHandle
  savedVersions: Ref<ValueVersions>
  storedNulls: StoredNulls
  fields: Ref<Record<string, SerializedField>>
  fieldLayout: Ref<LayoutNode[] | undefined>
  mode: Ref<'multi' | 'single'>
  translatable: Ref<boolean>
  blocksEnabled: Ref<boolean>
  workflow: Ref<Workflow | undefined>
  editorType: Ref<string>
  editorOwned: Ref<string[]>
  stored: Ref<boolean>
  baseline: Ref<Record<string, unknown>>
  blocksField: ComputedRef<string>
  slugKeys: ComputedRef<string[]>
  derived: ComputedRef<Record<string, string>>
  following: Record<string, boolean>
  blockErrors: Ref<BlockErrors>
  rowErrors: RowErrors
  resetHistory: () => void
  setTranslations: (row: Document | null) => void
  refreshState: () => Promise<void>
  loadTranslationContext: () => Promise<void>
  loadDelivery: () => Promise<void>
  /** Puts what the editor shows over a multi entry as read, such as its working copy. */
  overlay?: (row: Document, background: boolean) => Promise<Document>
  /** Called with every record the form is read from. */
  taken?: (row: Document) => void
  /** Called whenever the values of a form on screen are replaced by those of a record. */
  replaced?: () => void
}

export function useEditFormLoad(opts: UseEditFormLoadOptions) {
  const {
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
    fields,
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
    overlay,
    taken,
    replaced,
    prepare,
  } = opts
  const { api, capabilities } = deps

  function fieldKeys() {
    return Object.keys(fields.value)
  }

  const loadedUpdatedAt = ref<number | null>(null)
  const baselineGeneration = ref(0)

  const readValues = (source: Record<string, unknown> | null) =>
    storedValues(source, {
      fields: fields.value,
      locale: locale.value,
      primaryLocale: primaryLocale.value,
      statusField: workflow.value?.field,
    })

  const storedAddresses = shallowRef<Record<string, unknown>>({})

  function formValuesOf(source: Record<string, unknown> | null): Record<string, unknown> {
    const next = readValues(source)
    if (blocksField.value) next[blocksField.value] ??= []

    const startPage = startPageOf(schema.value, collection)
    for (const k of slugKeys.value) next[k] = slugFromWire(next[k], startPage?.field === k ? startPage.slug : undefined)
    return next
  }

  function rebaseline(source: Record<string, unknown> | null, sent: Record<string, unknown> | null = null) {
    stored.value = source !== null
    if (source) taken?.(boundaryCast<Document>(source, 'json'))
    loadedUpdatedAt.value = versionOf(source)
    storedNulls.read(source)
    const next = formValuesOf(source)
    const read = readValues(source)
    storedAddresses.value = Object.fromEntries(slugKeys.value.map((key) => [key, read[key]]))

    const merged = sent ? mergeInFlightEdits(next, sent, snapshotValues(values)) : next
    for (const k of Object.keys(merged)) {
      values[k] = merged[k]
      versions.bump(k)
    }

    for (const target of Object.keys(derived.value)) following[target] = source?.[target] == null
    baseline.value = snapshotValues(next)
    savedVersions.value = Object.fromEntries(
      Object.keys(merged)
        .filter((k) => merged[k] === next[k])
        .map((k) => [k, versions.of(k) ?? -1]),
    )

    resetHistory()
    blockErrors.value = new Map()
    for (const k of Object.keys(rowErrors)) Reflect.deleteProperty(rowErrors, k)
    baselineGeneration.value += 1
  }

  async function loadRow(background = false): Promise<Document | null> {
    const options = { query: { locale: locale.value }, ...(background ? { background } : {}) }
    if (mode.value === 'single') {
      try {
        const verb = capabilities.hasVerb(collection, 'getAny') ? 'getAny' : 'get'
        return await api<Document>(capabilities.verbRoute(collection, verb), options)
      } catch (e) {
        if (apiErrorCode(e) !== 'NOT_FOUND') throw e
        return null
      }
    }
    if (id === 'new') return null
    const row = await api<Document>(capabilities.verbRoute(collection, 'readAny', { id }), options)
    return overlay === undefined ? row : await overlay(row, background)
  }

  const versionOf = (row: Record<string, unknown> | null): number | null =>
    typeof row?.updatedAt === 'number' ? row.updatedAt : null
  const storedRecord = (row: Document): StoredRecord => ({ row, values: formValuesOf(row), updatedAt: versionOf(row) })

  async function readStored(background = false): Promise<StoredRecord | null> {
    if (id === 'new' && mode.value === 'multi') return null
    let row: Document | null
    try {
      row = await loadRow(background)
    } catch (e) {
      if (apiErrorCode(e) === 'NOT_FOUND') return null
      throw e
    }
    return row === null ? null : storedRecord(row)
  }

  async function readPage(): Promise<StoredRecord | null> {
    if (id === 'new' || mode.value !== 'multi') return null
    try {
      const row = await api<Document>(capabilities.verbRoute(collection, 'readAny', { id }), {
        query: { locale: locale.value },
      })
      return storedRecord(row)
    } catch (e) {
      if (apiErrorCode(e) === 'NOT_FOUND') return null
      throw e
    }
  }

  function takeRow(row: Document | null, keep: Record<string, unknown>) {
    const nulls = new Map(
      Object.keys(keep)
        .filter((k) => valuesEqual(keep[k], values[k]))
        .map((k) => [k, storedNulls.holds(k)]),
    )
    rebaseline(row)
    for (const [k, value] of Object.entries(keep)) {
      values[k] = value
      versions.bump(k)
      const isNull = nulls.get(k)
      if (isNull !== undefined) storedNulls.mark(k, isNull)
    }
    replaced?.()
  }

  function rebaseOnto(record: StoredRecord, keep: Record<string, unknown>) {
    setTranslations(record.row)
    takeRow(record.row, keep)
    void refreshState()
  }

  async function reload(apply: (row: Document | null) => void) {
    apply(await loadRow())
    await Promise.all([loadTranslationContext(), loadDelivery()])
  }

  async function init() {
    const def = findCollection(schema.value, collection)
    if (!def) throw createError({ statusCode: 404, statusMessage: `Unknown collection: ${collection}` })
    const preparing = prepare?.(def.fields)
    if (preparing) await preparing
    fields.value = def.fields
    fieldLayout.value = def.fieldLayout
    mode.value = def.mode
    translatable.value = def.translatable
    blocksEnabled.value = def.blocks?.enabled ?? false
    workflow.value = def.workflow
    editorType.value = def.editor || (def.blocks?.enabled ? 'blocks' : 'fields')
    editorOwned.value = editorOwnedFields(schema.value, collection)

    const row = await loadRow()
    setTranslations(row)
    rebaseline(row)
    await Promise.all([loadTranslationContext(), loadDelivery()])
  }

  return {
    storedAddresses,
    fieldKeys,
    formValuesOf,
    rebaseline,
    reload,
    init,
    readStored,
    readPage,
    rebaseOnto,
    takeRow,
    loadedUpdatedAt,
    baselineGeneration,
  }
}
