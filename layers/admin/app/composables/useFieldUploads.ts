import { computed, effectScope, nextTick, onScopeDispose, ref, shallowReactive, type ComputedRef, type Ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { uploadQuestion } from '../utils/questions'
import { leavesContent } from '../utils/route-update'
import { uploadedEntries } from '../utils/uploaded-entries'
import type { RowMemory } from '../utils/row-memory'
import { uploadPlace } from '../utils/upload-place'
import { findInTree, type BlockRow } from '../utils/block-tree'
import { boundaryCast } from '#kestrel/cast'
import { BLOCK_SCOPE_PREFIX } from '../utils/editor-form-context'
import { pluralRule } from '../utils/validation-text'
import { useMediaFieldUpload } from './useMediaFieldUpload'
import type { UploadItem } from './useMediaUpload'
import { compactText, fixOf, messageOf, technicalOf } from '../utils/display-text'
import { useUnsavedGuard } from './useUnsavedGuard'
import { useToast } from '#kestrel-admin/composables/useToast'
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
  left: Ref<string>
  /** Shows the session in `field`; the returned function takes it off the screen again. */
  attach: (field: UploadField) => () => void
}

export interface FieldUploads {
  /** The uploads of the field at `address`, started earlier or new. */
  session: (address: string, field: UploadField) => FieldUploadSession
  /** The names of the files that are not in the form yet because their upload still runs. */
  running: () => string[]
  /** Says that the record was stored without `names`, in place of the last such message; without names it only takes that down. */
  sayLeft: (names: readonly string[], how: { published: boolean, merged?: boolean }) => void
  /** `reveal` takes the editor to the place a JSON Pointer names, for the message about a failed upload. */
  onReveal: (reveal: (pointer: string) => void) => void
  /** The ids of the blocks in which an upload runs. */
  uploadingBlocks: ComputedRef<ReadonlySet<string>>
  /** Writes the files that arrived during a save conflict into the form as it is after the chosen version replaced it; with `false` they are forgotten. */
  replay: (apply: boolean) => void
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
  /** Whether a save conflict waits for an answer, so that the form is about to be replaced. */
  conflicted: () => boolean
}

interface Held {
  address: string
  items: readonly MediaItem[]
  before: string
  memory: Map<string, RowMemory>
  multiple: boolean
  max: number | undefined
  gone: () => void
}

interface Left {
  id: number
  names: string[]
  how: { published: boolean, merged?: boolean }
  landed: Map<string, string[]>
}

/**
 * The uploads into the media fields of one form. They outlive the field that started them: a finished one writes its
 * files into its place in the form even while no field shows it, and leaving the page asks while one is sending.
 */
export function useFieldUploads(options: UseFieldUploadsOptions): FieldUploads {
  const { t, lang } = useT()
  const toast = useToast()
  const scope = effectScope(true)
  const sessions = shallowReactive(new Map<string, FieldUploadSession>())
  const failureToasts = new Set<() => void>()
  let reveal: ((pointer: string) => void) | null = null
  let left: Left | null = null
  let held: Held[] = []
  onScopeDispose(() => {
    scope.stop()
    dismissLeft()
    for (const dismiss of failureToasts) dismiss()
  })
  const running = () => [...sessions.values()].flatMap((s) => s.intake.unhandled())
  const uploadingBlocks = computed(() => new Set([...sessions].flatMap(([address, s]) => {
    const [at = ''] = address.split('/')
    return at.startsWith(BLOCK_SCOPE_PREFIX) && s.intake.unhandled().length ? [at.slice(BLOCK_SCOPE_PREFIX.length)] : []
  })))
  useUnsavedGuard(() => running().length > 0, () => uploadQuestion(t), { updateDrops: leavesContent })

  function dismissLeft(): void {
    if (left) toast.dismiss(left.id)
    left = null
  }

  function pushLeft(names: readonly string[], how: Left['how']): number {
    const kind = how.published ? 'publishedWithout' : 'savedWithout'
    const lead = t(`toast.${kind}_${pluralRule(lang.value, names.length)}`, { name: names.join(', ') })
    const fix = t(how.published && options.publishStep() ? 'toast.publishedWithout.fixPublish' : `toast.${kind}.fix`)
    return toast.warning({ message: how.merged ? `${lead} ${t('toast.othersKept')}` : lead, fix }, 0)
  }

  function sayLeft(names: readonly string[], how: Left['how']): void {
    dismissLeft()
    if (names.length) left = { id: pushLeft(names, how), names: [...names], how, landed: new Map() }
  }

  function ended(names: readonly string[], field?: string): void {
    if (!left) return
    const own = left.names.filter((name) => names.includes(name))
    if (!own.length) return
    left.names = left.names.filter((name) => !own.includes(name))
    if (field !== undefined) left.landed.set(field, [...(left.landed.get(field) ?? []), ...own])
    toast.dismiss(left.id)
    if (left.names.length) left.id = pushLeft(left.names, left.how)
    else if (left.landed.size) {
      const said = [...left.landed].map(([label, files]) => t(`toast.nowInField_${pluralRule(lang.value, files.length)}`, { name: files.join(', '), field: label }))
      left.id = toast.info(said.join(' '), 0)
    }
    else left = null
  }

  const placeOf = (address: string, memory = options.memory) => uploadPlace({ values: options.values, blocksField: options.blocksField(), address, memory, propsOf: options.propsOf })

  const blockOf = (address: string): BlockRow | null => {
    const [at = ''] = address.split('/')
    if (!at.startsWith(BLOCK_SCOPE_PREFIX)) return null
    const blocks = boundaryCast<BlockRow[] | undefined>(options.values[options.blocksField()], 'json') ?? []
    return findInTree(blocks, at.slice(BLOCK_SCOPE_PREFIX.length))?.block ?? null
  }

  function replay(apply: boolean): void {
    const waiting = held
    held = []
    if (!apply) return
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
      const result = uploadedEntries(t, lang.value, place.value, missing.map((item) => item.id), { multiple: entry.multiple, max: entry.max, unchanged })
      if (result.value !== undefined) {
        options.write(place.root, place.replaced(result.value), place.step)
        place.remember(result.value)
        for (const [list, rows] of entry.memory) options.memory.set(list, rows)
      }
      if (result.notice) toast.warning(`${missing.map((item) => item.filename).join(', ')}: ${result.notice}`, 0)
    }
  }

  function open(address: string, first: UploadField): FieldUploadSession {
    let field = first
    let shown = false
    const notice = ref('')
    const opened = blockOf(address)
    const block = opened ? options.blockLabel(opened) : ''
    const failures = new Map<string, { id: number, names: readonly string[] }>()

    function dismissFailures(): void {
      for (const { id } of failures.values()) toast.dismiss(id)
      failures.clear()
    }
    failureToasts.add(dismissFailures)

    function onFailed(item: UploadItem): void {
      const awaited = left?.names.includes(item.filename) === true
      if (shown && !awaited) return
      ended([item.filename])
      const said = item.message ?? ''
      const cause = messageOf(said) === t('media.uploadFailedReason') ? '' : messageOf(said)
      const fix = fixOf(said)
      const key = `${cause}\n${fix ?? ''}`
      const known = failures.get(key)
      if (known) toast.dismiss(known.id)
      const names = [...new Set([...(known?.names ?? []), item.filename])]
      const lead = t('field.media.uploadFailedIn', { name: names.join(', '), field: field.name() })
      const message = compactText({ message: [lead, cause].filter(Boolean).join(' '), fix, technical: technicalOf(said) })
      const pointer = options.blocksField() || address.includes('#') ? placeOf(address)?.pointer : undefined
      const id = pointer === undefined
        ? toast.error(message, 0)
        : toast.errorWithAction(message, { label: t('field.media.uploadFailedIn.go'), run: () => goTo(names) }, 0)
      failures.set(key, { id, names })
    }

    function snapshot(): string {
      return shown ? field.snapshot() : JSON.stringify(placeOf(address)?.value ?? null)
    }

    function sayGone(names: readonly string[]): void {
      const form = pluralRule(lang.value, names.length)
      const params = { name: names.join(', '), count: names.length, field: field.name(), block }
      const removed = opened !== null && blockOf(address) === null
      toast.warning({ message: t(removed ? `field.media.uploadBlockGone_${form}` : `field.media.uploadGone_${form}`, params), fix: t('field.media.uploadGone.fix') }, 0)
    }

    function goTo(names: readonly string[]): void {
      const place = placeOf(address)
      if (place) reveal?.(place.pointer)
      else sayGone(names)
    }

    function settle(items: readonly MediaItem[]): void {
      const value = placeOf(address)?.value
      const present = Array.isArray(value) ? value : [value]
      const landed = items.filter((item) => present.includes(item.id))
      ended(landed.map((item) => item.filename), field.name())
      ended(items.map((item) => item.filename))
    }

    function onUploaded(items: MediaItem[], unchanged: boolean): void {
      const place = placeOf(address)
      if (!options.conflicted()) held = []
      else held.push({ address, items, before: JSON.stringify(place?.value ?? null), memory: new Map(options.memory), multiple: field.multiple(), max: field.max(), gone: () => sayGone(items.map((item) => item.filename)) })
      if (shown) {
        field.apply(items, unchanged)
        void nextTick(() => settle(items))
        return
      }
      if (!place) {
        ended(items.map((item) => item.filename))
        sayGone(items.map((item) => item.filename))
        return
      }
      const result = uploadedEntries(t, lang.value, place.value, items.map((item) => item.id), { multiple: field.multiple(), max: field.max(), unchanged })
      if (result.value !== undefined) {
        options.write(place.root, place.replaced(result.value), place.step)
        place.remember(result.value)
      }
      notice.value = result.notice ?? ''
      settle(items)
    }

    const intake = useMediaFieldUpload({
      accept: () => field.accept(),
      multiple: () => field.multiple(),
      folder: () => field.folder(),
      snapshot,
      onUploaded,
      onFailed,
      onCancelled: (filename) => ended([filename]),
    })

    return {
      intake,
      left: notice,
      attach(next) {
        field = next
        shown = true
        dismissFailures()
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
    sayLeft,
    replay,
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
