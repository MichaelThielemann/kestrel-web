import type { ComputedRef, Ref } from 'vue'
import type { AdminSchema, Document } from '#kestrel-admin/types/api'
import type { LayoutNode, SerializedField, Workflow } from '#kestrel-admin/types/kestrel'
import { editorOwnedFields, findCollection, homeSlugOf } from '#kestrel-admin/utils/collections'
import { mergeInFlightEdits, slugFromWire, snapshotValues } from '../utils/edit-form'
import type { ActionDeps } from '../actions/types'
import type { StoredRecord } from '../utils/save-conflict'
import { storedValues } from '../utils/stored-values'
import { boundaryCast } from '#kestrel/cast'
import type { BlockErrors, RowErrors } from './useEditFormValidation'
import type { ValueVersions, ValueVersionsHandle } from './useValueVersions'
import { apiErrorCode } from '#kestrel-core/app/utils/api-error'

export interface UseEditFormLoadOptions {
  deps: ActionDeps
  schema: Ref<AdminSchema | null>
  collection: string
  id: string
  locale: Ref<string>
  primaryLocale: Ref<string>
  values: Record<string, unknown>
  versions: ValueVersionsHandle
  savedVersions: Ref<ValueVersions>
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
    deps, schema, collection, id, locale, primaryLocale, values, versions, savedVersions, fields, fieldLayout, mode, translatable,
    blocksEnabled, workflow, editorType, editorOwned, stored, baseline,
    blocksField, slugKeys, derived, following, blockErrors, rowErrors, resetHistory,
    setTranslations, loadTranslationContext, loadDelivery, overlay, taken, replaced,
  } = opts
  const { api, capabilities } = deps

  function fieldKeys() {
    return Object.keys(fields.value)
  }

  const loadedUpdatedAt = ref<number | null>(null)
  const baselineGeneration = ref(0)

  let inFlightSnapshot: Record<string, unknown> | null = null

  function setInFlightSnapshot(snap: Record<string, unknown> | null) {
    inFlightSnapshot = snap
  }

  function formValuesOf(source: Record<string, unknown> | null): Record<string, unknown> {
    const next = storedValues(source, { fields: fields.value, locale: locale.value, primaryLocale: primaryLocale.value, statusField: workflow.value?.field })
    if (blocksField.value) next[blocksField.value] ??= []

    for (const k of slugKeys.value) next[k] = slugFromWire(next[k], homeSlugOf(schema.value))
    return next
  }

  function rebaseline(source: Record<string, unknown> | null) {
    stored.value = source !== null
    if (source) taken?.(boundaryCast<Document>(source, 'json'))
    loadedUpdatedAt.value = typeof source?.updatedAt === 'number' ? source.updatedAt : null
    const next = formValuesOf(source)

    const merged = inFlightSnapshot ? mergeInFlightEdits(next, inFlightSnapshot, snapshotValues(values)) : next
    for (const k of Object.keys(merged)) {
      values[k] = merged[k]
      versions.bump(k)
    }

    for (const target of Object.keys(derived.value)) following[target] = source?.[target] == null
    baseline.value = snapshotValues(next)
    savedVersions.value = Object.fromEntries(Object.keys(merged).filter((k) => merged[k] === next[k]).map((k) => [k, versions.of(k) ?? -1]))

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

  async function readStored(background = false): Promise<StoredRecord | null> {
    if (id === 'new' && mode.value === 'multi') return null
    let row: Document | null
    try {
      row = await loadRow(background)
    } catch (e) {
      if (apiErrorCode(e) === 'NOT_FOUND') return null
      throw e
    }
    if (row === null || typeof row.updatedAt !== 'number') return null
    return { row, values: formValuesOf(row), updatedAt: row.updatedAt }
  }

  async function readPage(): Promise<StoredRecord | null> {
    if (id === 'new' || mode.value !== 'multi') return null
    try {
      const row = await api<Document>(capabilities.verbRoute(collection, 'readAny', { id }), { query: { locale: locale.value } })
      return typeof row.updatedAt === 'number' ? { row, values: formValuesOf(row), updatedAt: row.updatedAt } : null
    } catch (e) {
      if (apiErrorCode(e) === 'NOT_FOUND') return null
      throw e
    }
  }

  function takeRow(row: Document | null, keep: Record<string, unknown>) {
    rebaseline(row)
    for (const [k, value] of Object.entries(keep)) {
      values[k] = value
      versions.bump(k)
    }
    replaced?.()
  }

  function rebaseOnto(record: StoredRecord, keep: Record<string, unknown>) {
    setTranslations(record.row)
    takeRow(record.row, keep)
  }

  async function reload(keep: () => Record<string, unknown> = () => ({})) {
    setInFlightSnapshot(null)
    const before = snapshotValues(values)
    const row = await loadRow()
    const kept = keep()
    setTranslations(row)
    setInFlightSnapshot(before)
    takeRow(row, kept)
    setInFlightSnapshot(null)
    await Promise.all([loadTranslationContext(), loadDelivery()])
  }

  async function init() {
    const def = findCollection(schema.value, collection)
    if (!def) throw createError({ statusCode: 404, statusMessage: `Unknown collection: ${collection}` })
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

  return { fieldKeys, formValuesOf, rebaseline, reload, init, setInFlightSnapshot, readStored, readPage, rebaseOnto, takeRow, loadedUpdatedAt, baselineGeneration }
}
