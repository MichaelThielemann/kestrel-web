import { computed, readonly, ref, toRaw, type ComputedRef, type Ref } from 'vue'
import type { ConfirmPort, Translate } from '../actions/types'
import { placeName, type GapSchema } from '../utils/gap-places'
import { removalQuestion } from '../utils/questions'
import { beyond, removesAnything } from '../utils/richtext/gone-content'
import { removedTextsReader, type BlockOrigins, type RemovedText } from '../utils/richtext/removed-texts'
import { removedItems } from '../utils/richtext/stored-note'
import type { RichtextLoss } from '../utils/richtext-loss'
import type { RowMemory } from '../utils/row-memory'

export interface UseRemovedContentOptions {
  t: Translate
  lang: () => string
  ask: ConfirmPort
  /** Whether the entry is stored at all. */
  stored: Readonly<Ref<boolean>>
  baseline: Readonly<Ref<Record<string, unknown>>>
  values: Record<string, unknown>
  valuesRevision: Readonly<Ref<number>>
  schema: () => GapSchema
  blocksField: ComputedRef<string>
  rowMemory: ReadonlyMap<string, RowMemory>
  blockOrigins: BlockOrigins
  /** Whether the form is still on screen. */
  open: () => boolean
  /** The fields the next save sends. */
  writtenKeys: () => readonly string[]
  /** The values of the published version when the next save writes a working copy beside it; null when it does not. */
  published: () => Readonly<Record<string, unknown>> | null
  /** Whether the person can restore the fields `keys` as they are stored now after a write; null when that is not known. */
  canRestore: (keys: readonly string[], publishing: boolean) => Promise<boolean | null>
}

const fieldOf = ({ pointer }: RemovedText): string => pointer.split('/')[1] ?? ''
const holds = (value: unknown, text: string): boolean => value === text || (typeof value === 'object' && value !== null && Object.values(value).some((entry) => holds(entry, text)))
const idOf = (entry: RemovedText): string => JSON.stringify([entry.place, entry.before])

/** What the open form takes out of storage without the person editing having removed it, and the question before a save does so. */
export function useRemovedContent(opts: UseRemovedContentOptions) {
  const { t } = opts
  const agreed = new Map<string, RichtextLoss>()
  const reading = ref(false)
  const readRemoved = removedTextsReader()
  function readAll(): RemovedText[] {
    if (!opts.stored.value) return []
    const after = toRaw(opts.values)
    return readRemoved({ before: toRaw(opts.baseline.value), after, keys: Object.keys(after), blocksField: opts.blocksField.value, schema: opts.schema(), rowMemory: opts.rowMemory, blockOrigins: opts.blockOrigins })
  }
  const removed = computed(() => {
    void opts.valuesRevision.value
    return readAll()
  })

  async function leftOf(open: readonly RemovedText[], publishing: boolean): Promise<'copy' | 'versions' | 'lost' | null> {
    const published = publishing ? null : opts.published()
    if (published !== null) return open.every((entry) => holds(published[fieldOf(entry)], entry.before)) ? 'copy' : 'lost'
    reading.value = true
    try {
      const restorable = await opts.canRestore([...new Set(open.map(fieldOf))], publishing)
      return restorable === null ? null : restorable ? 'versions' : 'lost'
    } finally {
      reading.value = false
    }
  }

  function isAgreed(entry: RemovedText): boolean {
    const loss = agreed.get(idOf(entry))
    return loss !== undefined && !removesAnything(beyond(entry.loss, loss))
  }

  function unasked(): RemovedText[] {
    const keys = opts.writtenKeys()
    const open = readAll().filter((entry) => keys.includes(fieldOf(entry)))
    return open.every(isAgreed) ? [] : open
  }

  return {
    /** Whether the question is held back until the versions are read. */
    reading: readonly(reading),
    /** What a save takes from the stored text that `value` replaces in the field `name` of `block`; undefined when that is nothing. */
    removedFrom(block: string | null, name: string, value: string): RemovedText | undefined {
      return removed.value.find((entry) => entry.block === block && entry.name === name && entry.after === value)
    },
    /** Asks once before a save, or the publishing it is part of, takes stored content out; false when the person wants to keep it. */
    async confirmRemoval(publishing: boolean): Promise<boolean> {
      for (let open = unasked(); open.length > 0; open = unasked()) {
        const removals = open.map(({ pointer, loss, keepsWords }) => ({
          place: placeName(pointer, toRaw(opts.values), opts.schema(), opts.lang(), t),
          items: removedItems(t, loss),
          ...(loss.anchors ? { effect: t('ask.removal.anchors') } : {}),
          keepsWords: keepsWords && loss.pictures.length === 0,
        }))
        const before = await leftOf(open, publishing)
        if (!opts.open() || !await opts.ask(removalQuestion(t, removals, before, publishing))) return false
        for (const entry of open) agreed.set(idOf(entry), entry.loss)
      }
      return true
    },
    /** Called after a save went through: what it removed is no longer stored, and the same content stored again is asked for anew. */
    forgetAgreed(): void {
      agreed.clear()
    },
  }
}
