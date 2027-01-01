import {
  computed,
  effectScope,
  nextTick,
  onScopeDispose,
  shallowReactive,
  shallowRef,
  type ComputedRef,
  type Ref,
} from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { uploadQuestion, uploadWriteQuestion } from '../utils/questions'
import { leavesContent } from '../utils/route-update'
import { fixOf, withFix, type DisplayText } from '../utils/display-text'
import { humanizeSize } from '../utils/library'
import { uploadedEntries, type FieldNotice } from '../utils/uploaded-entries'
import type { RowMemory } from '../utils/row-memory'
import { uploadPlace } from '../utils/upload-place'
import { findInTree, type BlockRow } from '../utils/block-tree'
import { boundaryCast } from '#kestrel/cast'
import { BLOCK_SCOPE_PREFIX } from '../utils/editor-form-context'
import { useMediaFieldUpload } from './useMediaFieldUpload'
import type { UploadItem } from './useMediaUpload'
import { useUploadOutcomes, type FieldUploadEnd, type UploadRef } from './useUploadOutcomes'
import { useUnsavedGuard } from './useUnsavedGuard'
import { useT } from '#kestrel-admin/composables/useT'

/** A media field on screen, as the upload it started sees it. */
export interface UploadField {
  name: () => string
  accept: () => MediaAccept
  multiple: () => boolean
  max: () => number | undefined
  folder: () => string
  snapshot: () => string
  apply: (items: MediaItem[], unchanged: boolean) => void
}

export interface FieldUploadSession {
  intake: ReturnType<typeof useMediaFieldUpload>
  /** What a finished upload has to say to the field that is shown next. */
  left: Ref<FieldNotice | null>
  /** Shows the session in `field`; the returned function takes it off the screen again. */
  attach: (field: UploadField) => () => void
}

export interface FieldUploads {
  /** The uploads of the field at `address`, started earlier or new. */
  session: (address: string, field: UploadField) => FieldUploadSession
  /** The uploads whose files are not in the form yet because they still run. */
  running: () => UploadRef[]
  /** Says that the record was stored without these uploads, in place of the last such message; without any it only takes that down. */
  sayLeft: ReturnType<typeof useUploadOutcomes>['sayLeft']
  /** `reveal` takes the editor to the place a JSON Pointer names, for the message about a failed upload. */
  onReveal: (reveal: (pointer: string) => void) => void
  /** The ids of the blocks in which an upload runs. */
  uploadingBlocks: ComputedRef<ReadonlySet<string>>
  /**
   * Opens a flow that may replace the values of the form, from its question on; the returned function closes it. A file
   * that arrives while a flow is open is in its field at once, and is written there again, or said to be left out,
   * after the values were replaced. A flow that replaces nothing drops what it noted.
   */
  replacing: () => () => void
  /** To be called wherever the values of the form are replaced. */
  valuesReplaced: () => void
}

export interface UseFieldUploadsOptions {
  values: Record<string, unknown>
  blocksField: () => string
  memory: Map<string, RowMemory>
  propsOf: (block: BlockRow) => Record<string, unknown>
  /** Writes `value` into the form field `name` as an undo step of its own. */
  write: (name: string, value: unknown, step: string) => void
  blockLabel: (block: BlockRow) => string
  /** Whether a save of the record also needs publishing before visitors see it. */
  publishStep: () => boolean
  /** The label of the list that holds the rows of the field at `address`. */
  listLabel: (address: string) => string
}

interface Held {
  address: string
  uploads: readonly UploadRef[]
  items: readonly MediaItem[]
  before: string
  memory: Map<string, RowMemory>
  multiple: boolean
  max: number | undefined
  field: () => string
  gone: () => void
}

type Session = FieldUploadSession & { uploading: () => UploadRef[] }

/**
 * The uploads into the media fields of one form. They outlive the field that started them: a finished one writes its
 * files into its place in the form even while no field shows it, and leaving the page asks while one is sending.
 */
export function useFieldUploads(options: UseFieldUploadsOptions): FieldUploads {
  const { t, lang } = useT()
  const scope = effectScope(true)
  const sessions = shallowReactive(new Map<string, Session>())
  const outcomes = useUploadOutcomes(options.publishStep)
  let reveal: ((pointer: string) => void) | null = null
  let held: Held[] = []
  let flows = 0
  let replacements = 0
  let opened = 0
  onScopeDispose(() => {
    scope.stop()
    outcomes.dismiss()
  })
  const running = () => [...sessions.values()].flatMap((s) => s.uploading())
  const uploadingBlocks = computed(
    () =>
      new Set(
        [...sessions].flatMap(([address, s]) => {
          const [at = ''] = address.split('/')
          return at.startsWith(BLOCK_SCOPE_PREFIX) && s.uploading().length ? [at.slice(BLOCK_SCOPE_PREFIX.length)] : []
        }),
      ),
  )
  useUnsavedGuard(
    () => running().length > 0,
    () => uploadQuestion(t),
    { updateDrops: leavesContent, beforeWrite: () => uploadWriteQuestion(t) },
  )

  const placeOf = (address: string, memory = options.memory) =>
    uploadPlace({
      values: options.values,
      blocksField: options.blocksField(),
      address,
      memory,
      propsOf: options.propsOf,
    })

  const blockOf = (address: string): BlockRow | null => {
    const [at = ''] = address.split('/')
    if (!at.startsWith(BLOCK_SCOPE_PREFIX)) return null
    const blocks = boundaryCast<BlockRow[] | undefined>(options.values[options.blocksField()], 'json') ?? []
    return findInTree(blocks, at.slice(BLOCK_SCOPE_PREFIX.length))?.block ?? null
  }

  function replacing(): () => void {
    if (flows++ === 0) held = []
    const before = replacements
    let open = true
    return () => {
      if (!open) return
      open = false
      flows -= 1
      if (replacements > before) replay()
      if (flows === 0) held = []
    }
  }

  function replay(): void {
    const waiting = held
    held = []
    for (const entry of waiting) {
      const place = placeOf(entry.address, entry.memory)
      if (!place) {
        entry.gone()
        continue
      }
      const present = Array.isArray(place.value) ? place.value : [place.value]
      const missing = entry.items.filter((item) => !present.includes(item.id))
      if (!missing.length) continue
      const unchanged = JSON.stringify(place.value ?? null) === entry.before
      const result = uploadedEntries(
        t,
        lang.value,
        place.value,
        missing.map((item) => item.id),
        { multiple: entry.multiple, max: entry.max, unchanged },
      )
      if (result.value === undefined) {
        outcomes.ended(entry.uploads, { kind: 'gone', reason: 'replaced', field: entry.field() })
        continue
      }
      options.write(place.root, place.replaced(result.value), place.step)
      place.remember(result.value)
      for (const [list, rows] of entry.memory) options.memory.set(list, rows)
      if (!result.notice) continue
      const refused = new Set(result.notice.files)
      const names = entry.items.filter((item) => refused.has(item.id)).map((item) => item.filename)
      outcomes.noRoom(names, entry.field(), String(entry.max))
    }
  }

  function open(address: string, first: UploadField): Session {
    let field = first
    let shown = false
    const session = `${++opened}`
    const notice = shallowRef<FieldNotice | null>(null)
    const inBlock = blockOf(address)
    const block = inBlock ? options.blockLabel(inBlock) : ''

    const uploadOf = (item: Pick<UploadItem, 'id' | 'filename'>): UploadRef => ({
      id: `${session}:${item.id}`,
      name: item.filename,
    })

    function snapshot(): string {
      return shown ? field.snapshot() : JSON.stringify(placeOf(address)?.value ?? null)
    }

    function goneEnd(): FieldUploadEnd {
      return inBlock && !blockOf(address)
        ? { kind: 'gone', reason: 'block', field: field.name(), block }
        : { kind: 'gone', reason: 'row', field: options.listLabel(address) }
    }

    function goTo(uploads: readonly UploadRef[]): void {
      const place = placeOf(address)
      if (place) reveal?.(place.pointer)
      else outcomes.ended(uploads, goneEnd())
    }

    function refusalFix(item: UploadItem): DisplayText {
      const said = item.message ?? ''
      const limit = intake.maxUploadBytes.value
      let fix: string | undefined
      if (item.code === 'UNSUPPORTED')
        fix = intake.types.value
          ? t('field.media.uploadRefused.types', { types: intake.types.value })
          : t('field.media.uploadRefused.type')
      else if ((item.code === 'TOO_LARGE' || item.code === 'PAYLOAD_TOO_LARGE') && limit !== null)
        fix = t('field.media.uploadRefused.size', { limit: humanizeSize(limit, lang.value) })
      return fix === undefined || fixOf(said) ? said : withFix(said, fix)
    }

    function onStopped(kind: 'failed' | 'refused', item: UploadItem): void {
      const upload = uploadOf(item)
      const reachable = (options.blocksField() || address.includes('#')) && placeOf(address) !== null
      outcomes.ended(
        [upload],
        {
          kind,
          field: field.name(),
          said: kind === 'refused' ? refusalFix(item) : (item.message ?? ''),
          noAnswer: item.noAnswer,
          goTo: reachable ? () => goTo([upload]) : undefined,
        },
        shown,
      )
    }

    function settle(uploads: readonly UploadRef[], items: readonly MediaItem[]): void {
      const value = placeOf(address)?.value
      const present = Array.isArray(value) ? value : [value]
      uploads.forEach((upload, i) =>
        outcomes.ended(
          [upload],
          present.includes(items[i]!.id) ? { kind: 'entered', field: field.name() } : { kind: 'kept' },
        ),
      )
    }

    function onUploaded(items: MediaItem[], unchanged: boolean, ids: string[]): void {
      const uploads = items.map((item, i) => ({ id: `${session}:${ids[i]}`, name: item.filename }))
      const place = placeOf(address)
      if (flows > 0) {
        held.push({
          address,
          uploads,
          items,
          before: JSON.stringify(place?.value ?? null),
          memory: new Map(options.memory),
          multiple: field.multiple(),
          max: field.max(),
          field: field.name,
          gone: () => outcomes.ended(uploads, goneEnd()),
        })
      }
      if (shown) {
        field.apply(items, unchanged)
        void nextTick(() => settle(uploads, items))
        return
      }
      if (!place) return outcomes.ended(uploads, goneEnd())
      const result = uploadedEntries(
        t,
        lang.value,
        place.value,
        items.map((item) => item.id),
        { multiple: field.multiple(), max: field.max(), unchanged },
      )
      if (result.value !== undefined) {
        options.write(place.root, place.replaced(result.value), place.step)
        place.remember(result.value)
      }
      notice.value = result.notice ?? null
      settle(uploads, items)
    }

    const intake = useMediaFieldUpload({
      accept: () => field.accept(),
      multiple: () => field.multiple(),
      folder: () => field.folder(),
      snapshot,
      onUploaded,
      onStarted: (item) => outcomes.started(uploadOf(item)),
      onFailed: (item) => onStopped('failed', item),
      onRefused: (item) => onStopped('refused', item),
      onCancelled: (item) => outcomes.ended([uploadOf(item)], { kind: 'cancelled' }),
    })

    return {
      intake,
      left: notice,
      uploading: () => intake.unhandled().map((upload) => ({ id: `${session}:${upload.id}`, name: upload.name })),
      attach(next) {
        field = next
        shown = true
        outcomes.showing(session)
        return () => {
          if (field !== next) return
          shown = false
          if (!intake.dialogOpen.value) intake.dismissRefusal()
        }
      },
    }
  }

  return {
    running,
    sayLeft: outcomes.sayLeft,
    replacing,
    valuesReplaced() {
      replacements += 1
      queueMicrotask(replay)
    },
    uploadingBlocks,
    onReveal(next) {
      reveal = next
    },
    session(address, field) {
      const known = sessions.get(address)
      if (known) return known
      const created = scope.run(() => open(address, field))!
      sessions.set(address, created)
      return created
    },
  }
}
