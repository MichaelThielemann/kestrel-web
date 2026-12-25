import { effectScope, onScopeDispose, ref, type Ref } from 'vue'
import type { MediaItem } from '#kestrel-admin/types/api'
import type { MediaAccept } from '#kestrel-core/app/utils/media-accept'
import { uploadQuestion } from '../utils/questions'
import { leavesContent } from '../utils/route-update'
import { uploadedEntries } from '../utils/uploaded-entries'
import type { RowMemory } from '../utils/row-memory'
import { uploadPlace } from '../utils/upload-place'
import type { BlockRow } from '../utils/block-tree'
import { pluralRule } from '../utils/validation-text'
import { useMediaFieldUpload } from './useMediaFieldUpload'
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
}

export interface UseFieldUploadsOptions {
  values: Record<string, unknown>
  blocksField: () => string
  memory: Map<string, RowMemory>
  propsOf: (block: BlockRow) => Record<string, unknown>
  /** Writes `value` into the form field `name` as an undo step of its own. */
  write: (name: string, value: unknown, step: string) => void
}

/**
 * The uploads into the media fields of one form. They outlive the field that started them: a finished one writes its
 * files into its place in the form even while no field shows it, and leaving the page asks while one is sending.
 */
export function useFieldUploads(options: UseFieldUploadsOptions): FieldUploads {
  const { t, lang } = useT()
  const toast = useToast()
  const scope = effectScope(true)
  const sessions = new Map<string, FieldUploadSession>()
  onScopeDispose(() => scope.stop())
  useUnsavedGuard(() => [...sessions.values()].some((s) => s.intake.sending.value), () => uploadQuestion(t), { updateDrops: leavesContent })

  const placeOf = (address: string) => uploadPlace({ values: options.values, blocksField: options.blocksField(), address, memory: options.memory, propsOf: options.propsOf })

  function open(address: string, first: UploadField): FieldUploadSession {
    let field = first
    let shown = false
    const left = ref('')

    function snapshot(): string {
      return shown ? field.snapshot() : JSON.stringify(placeOf(address)?.value ?? null)
    }

    function onUploaded(items: MediaItem[], unchanged: boolean): void {
      if (shown) return field.apply(items, unchanged)
      const place = placeOf(address)
      if (!place) {
        const form = pluralRule(lang.value, items.length)
        const params = { name: items.map((item) => item.filename).join(', '), count: items.length, field: field.name() }
        toast.warning({ message: t(`field.media.uploadGone_${form}`, params), fix: t('field.media.uploadGone.fix') }, 0)
        return
      }
      const result = uploadedEntries(t, lang.value, place.value, items.map((item) => item.id), { multiple: field.multiple(), max: field.max(), unchanged })
      if (result.value !== undefined) {
        options.write(place.root, place.replaced(result.value), place.step)
        place.remember(result.value)
      }
      left.value = result.notice ?? ''
    }

    const intake = useMediaFieldUpload({
      accept: () => field.accept(),
      multiple: () => field.multiple(),
      folder: () => field.folder(),
      snapshot,
      onUploaded,
    })

    return {
      intake,
      left,
      attach(next) {
        field = next
        shown = true
        return () => {
          if (field !== next) return
          shown = false
          if (!intake.dialogOpen.value) intake.dismissRefusal()
        }
      },
    }
  }

  return {
    session(address, field) {
      const known = sessions.get(address)
      if (known) return known
      const created = scope.run(() => open(address, field))!
      sessions.set(address, created)
      return created
    },
  }
}
