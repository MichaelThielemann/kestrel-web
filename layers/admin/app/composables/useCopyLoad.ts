import type { ComputedRef, Ref } from 'vue'
import { BLOCK_ALIASES_FIELD } from '../utils/block-fields'
import type { FieldContentEqual } from '../utils/field-content'
import { dropEmpty, isBlank, type BlockFieldsByType } from '../utils/revision-normalize'
import {
  mergedBlockValues,
  ownVersionOver,
  planCopyMerge,
  sameFieldValue,
  type SaveConflict,
  type StoredRecord,
} from '../utils/save-conflict'
import { overlayCopy, type WorkingCopyView } from '../utils/working-copy'

export interface UseCopyLoadOptions {
  locale: Ref<string>
  fieldKeys: () => string[]
  statusField: ComputedRef<string>
  blocksField: ComputedRef<string>
  blockFields: () => BlockFieldsByType
  /** Compares two values of a field by what they hold. */
  equal?: FieldContentEqual
  /** Whether a field is `null` in one of two records only, where that is another content than an empty value. */
  nullDiffers?: (name: string, a: Record<string, unknown>, b: Record<string, unknown>) => boolean
  values: Record<string, unknown>
  formValuesOf: (source: Record<string, unknown> | null) => Record<string, unknown>
  dirty: () => boolean
  /** A count that grows with every write into the form. */
  revision: () => number
  loadedUpdatedAt: () => number | null
  /** Shows `page` in the form in place of what it holds. */
  replace: (page: StoredRecord) => void
  /** Shows the entry as stored again, for a copy that is gone. */
  reload: () => Promise<void>
  /** Runs a flow that may replace the values of the form, from its question until they are replaced. */
  replacing: <T>(flow: () => Promise<T>) => Promise<T>
  /** Called once the copy is in the form. */
  loaded?: () => void
  /** Says why the copy could not be loaded. */
  failed: (error: unknown) => void
  readPage: () => Promise<StoredRecord | null>
  readCopy: () => Promise<(WorkingCopyView & { base?: Record<string, unknown> | null }) | null>
  /** Makes what follows one undo step. */
  recordHistory: (name: string) => void
  historyDepth: () => number
  /** `asNull`: the copy holds `null` there, which the form shows as an empty value. */
  writeField: (name: string, value: unknown, asNull: boolean) => void
}

/**
 * Loads a working copy left beside an entry that is not live into the form, merged over the entry from the state the copy
 * began from. The copy counts as loaded, and a save names its version, until the loading is undone or the form reads anew.
 */
export function useCopyLoad(opts: UseCopyLoadOptions) {
  const loaded = shallowRef<{ updatedAt: number; depth: number } | null>(null)
  const version = computed(() =>
    loaded.value !== null && opts.historyDepth() >= loaded.value.depth ? loaded.value.updatedAt : null,
  )
  const asking = shallowRef<((yes: boolean) => void) | null>(null)
  const open = shallowRef<{
    conflict: SaveConflict
    copy: WorkingCopyView
    page: StoredRecord
    mine: Record<string, unknown>
    baseUnknown: boolean
  } | null>(null)
  let reading = false
  let loads = 0

  function put(page: StoredRecord, keep: Record<string, unknown>, copy: WorkingCopyView): void {
    if (opts.dirty() || page.updatedAt !== opts.loadedUpdatedAt()) opts.replace(page)
    const changed = Object.keys(keep).filter(
      (key) =>
        !sameFieldValue(key, opts.values[key], keep[key], opts.locale.value, opts.equal) ||
        opts.nullDiffers?.(key, copy.snapshot, page.row) === true,
    )
    if (changed.length === 0) return opts.loaded?.()
    loads += 1
    opts.recordHistory(`copy:load:${loads}`)
    for (const key of changed)
      opts.writeField(key, keep[key], copy.snapshot[key] === null && isBlank(dropEmpty(keep[key])))
    loaded.value = { updatedAt: copy.updatedAt, depth: opts.historyDepth() }
    opts.loaded?.()
  }

  function confirmDrop(): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      asking.value = (yes) => {
        asking.value = null
        resolve(yes)
      }
    })
  }

  const load = (): Promise<void> => opts.replacing(read)

  async function read(): Promise<void> {
    if (reading || asking.value !== null || open.value !== null) return
    if (opts.dirty() && !(await confirmDrop())) return
    reading = true
    try {
      const seen = opts.revision()
      const copy = await opts.readCopy()
      const page = await opts.readPage()
      if (copy === null || page === null) return await opts.reload()
      if (opts.revision() !== seen && !(await confirmDrop())) return
      const status = opts.statusField.value
      const began = copy.base ?? page.row
      const mine = opts.formValuesOf(overlayCopy(page.row, copy, status))
      const plan = planCopyMerge({
        fieldKeys: opts.fieldKeys().filter((key) => key !== status),
        baseline: copy.base ? opts.formValuesOf(copy.base) : null,
        values: mine,
        stored: page.values,
        blocksField: opts.blocksField.value,
        blockFields: opts.blockFields(),
        locale: opts.locale.value,
        equal: opts.equal,
        nullChanged: (name) =>
          name in began && name in copy.snapshot && opts.nullDiffers?.(name, copy.snapshot, began) === true,
      })
      if (plan.kind === 'merge') put(page, plan.keep, copy)
      else
        open.value = { conflict: { ...plan, kind: 'overlap', stored: page }, copy, page, mine, baseUnknown: !copy.base }
    } catch (error) {
      opts.failed(error)
    } finally {
      reading = false
    }
  }

  function resolve(fields: readonly string[], blocks: readonly string[]): void {
    const current = open.value
    if (current?.conflict.kind !== 'overlap') return
    const { conflict, copy, page, mine } = current
    const merged = conflict.blockChoices
      ? mergedBlockValues(conflict.blockChoices.resolve(new Set(blocks)), {
          fieldKeys: opts.fieldKeys(),
          stored: conflict.stored.values,
          blocksField: opts.blocksField.value,
          locale: opts.locale.value,
        })
      : {}
    open.value = null
    put(page, { ...conflict.keep, ...Object.fromEntries(fields.map((key) => [key, mine[key]])), ...merged }, copy)
  }

  function takeCopyVersion(): void {
    const current = open.value
    if (current?.conflict.kind !== 'overlap') return
    open.value = null
    const keep = ownVersionOver(current.conflict, current.mine, opts.blocksField.value, opts.locale.value)
    if (current.conflict.blocks && current.mine[BLOCK_ALIASES_FIELD] !== undefined)
      keep[BLOCK_ALIASES_FIELD] = current.mine[BLOCK_ALIASES_FIELD]
    put(current.page, keep, current.copy)
  }

  onUnmounted(() => asking.value?.(false))

  return {
    load,
    version,
    asking,
    resolve,
    takeCopyVersion,
    conflict: computed(() => open.value?.conflict ?? null),
    copyValues: computed(() => open.value?.mine ?? {}),
    baseUnknown: computed(() => open.value?.baseUnknown ?? false),
    close: () => {
      open.value = null
    },
    /** Takes the copy of version `updatedAt` as held by the form, for a flow that put its fields there itself. */
    holds: (updatedAt: number) => {
      loaded.value = { updatedAt, depth: 0 }
    },
    /** Ends the loaded state, for a form that no longer holds the copy. */
    forget: () => {
      loaded.value = null
    },
    /** Carries the loaded state across a rebase of the form that keeps its values. */
    carried(rebase: () => void): void {
      const before = version.value
      rebase()
      if (before !== null) loaded.value = { updatedAt: before, depth: 0 }
    },
    /** A new edit after the loading was undone makes it unreachable by redo. */
    edited(depth: number): void {
      if (loaded.value !== null && depth < loaded.value.depth) loaded.value = null
    },
  }
}
