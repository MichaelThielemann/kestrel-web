import { computed, onScopeDispose, readonly, ref, shallowRef, toRaw, watch, type ComputedRef, type Ref } from 'vue'
import type { ConfirmPort, Translate } from '../actions/types'
import { valuesEqual } from '../utils/edit-form'
import { inFormOrder, placeName, type GapSchema } from '../utils/gap-places'
import { humanizeFieldName } from '../utils/humanize'
import { removalQuestion, type Removal, type RemovalCause } from '../utils/questions'
import { joinedRows } from '../utils/removal-rows'
import { cleaningLoss } from '../utils/richtext/cleaned-content'
import { cleanedPlaces, cleanedTextsReader, type CleanedText } from '../utils/richtext/cleaned-texts'
import { beyond, inBoth, NO_LOSS, removesAnything } from '../utils/richtext/gone-content'
import { removedTextsReader, type BlockOrigins, type RemovedText } from '../utils/richtext/removed-texts'
import { removedItems } from '../utils/richtext/stored-note'
import type { RichtextLoss } from '../utils/richtext-loss'
import type { RowMemory } from '../utils/row-memory'
import { withoutStrays, type StraySchema, type StrayValue } from '../utils/stray-values'
import { strayIds, strayPlaces } from '../utils/stray-note'
import { pluralRule } from '../utils/validation-text'
import { useMediaNames } from './useMediaNames'

export interface UseRemovedContentOptions {
  t: Translate
  lang: () => string
  ask: ConfirmPort
  /** Whether the entry is stored at all. */
  stored: Readonly<Ref<boolean>>
  baseline: Readonly<Ref<Record<string, unknown>>>
  values: Record<string, unknown>
  valuesRevision: Readonly<Ref<number>>
  schema: () => GapSchema & StraySchema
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
  /** Puts `values` into the form in place of the ones without a field for some of their parts. */
  takeOut: (values: Readonly<Record<string, unknown>>) => void
}

const fieldOf = ({ pointer }: { pointer: string }): string => pointer.split('/')[1] ?? ''
const holds = (value: unknown, wanted: unknown): boolean => valuesEqual(value, wanted) || (typeof value === 'object' && value !== null && Object.values(value).some((entry) => holds(entry, wanted)))
const idOf = (entry: RemovedText): string => JSON.stringify([entry.place, entry.before])
const cleanedId = ({ block, pointer, text }: CleanedText): string => JSON.stringify([block, pointer.slice(pointer.lastIndexOf('/')), text])

interface Open {
  texts: RemovedText[]
  cleaned: CleanedText[]
  strays: StrayValue[]
}

function causesOf({ texts, cleaned, strays }: Open, lang: string): RemovalCause[] {
  return [
    ...(texts.some(({ loss }) => removesAnything({ ...loss, cleaned: [] })) ? ['editor' as const] : []),
    ...(cleaned.length > 0 || texts.some(({ loss }) => loss.cleaned.length > 0) ? ['cleaned' as const] : []),
    ...(strays.length > 0 ? [`field_${pluralRule(lang, strays.length)}` as const] : []),
  ]
}

/** What the open form takes out of storage without the person editing having removed it, and the question before a save does so. */
export function useRemovedContent(opts: UseRemovedContentOptions) {
  const { t } = opts
  const agreed = new Map<string, RichtextLoss>()
  const agreedCleaned = new Set<string>()
  const reading = ref(false)
  const readRemoved = removedTextsReader()
  const readCleaned = cleanedTextsReader()
  function readAll(): RemovedText[] {
    if (!opts.stored.value) return []
    const after = toRaw(opts.values)
    return readRemoved({ before: toRaw(opts.baseline.value), after, keys: Object.keys(after), blocksField: opts.blocksField.value, schema: opts.schema(), rowMemory: opts.rowMemory, blockOrigins: opts.blockOrigins })
  }
  const removed = computed(() => {
    void opts.valuesRevision.value
    return readAll()
  })

  const allCleaned = (): CleanedText[] => (opts.stored.value ? readCleaned({ ...opts.schema(), values: toRaw(opts.values), blocksField: opts.blocksField.value }) : [])
  const cleaned = computed(() => {
    void opts.valuesRevision.value
    const edited = removed.value.map((entry) => ({ ...entry, loss: inBoth(entry.loss, cleaningLoss(entry.before) ?? NO_LOSS) })).filter(({ loss }) => removesAnything(loss))
    return cleanedPlaces([...allCleaned(), ...edited])
  })

  const sendable = (keys: readonly string[]) => withoutStrays(toRaw(opts.values), keys, opts.blocksField.value, opts.schema())
  const strays = computed(() => {
    void opts.valuesRevision.value
    return sendable(Object.keys(toRaw(opts.values))).strays
  })

  const { names } = useMediaNames(() => strayIds(strays.value))
  const titleOf = (id: string): string | undefined => names.value.get(id)

  const goneBlocks = computed(() => (opts.writtenKeys().includes(opts.blocksField.value) ? strays.value.filter(({ kind }) => kind === 'type').map(({ name }) => humanizeFieldName(name)) : []))

  async function leftOf({ texts, cleaned, strays }: Open, publishing: boolean): Promise<'copy' | 'versions' | 'lost' | null> {
    const published = publishing ? null : opts.published()
    if (published !== null) return [...texts.map((entry) => [entry, entry.before] as const), ...cleaned.map((entry) => [entry, entry.text] as const), ...strays.map((entry) => [entry, entry.value] as const)].every(([entry, value]) => holds(published[fieldOf(entry)], value)) ? 'copy' : 'lost'
    if (strays.length + cleaned.length > 0 || texts.some(({ before }) => cleaningLoss(before) !== null)) return 'lost'
    reading.value = true
    try {
      const restorable = await opts.canRestore([...new Set(texts.map(fieldOf))], publishing)
      return restorable === null ? null : restorable ? 'versions' : 'lost'
    } finally {
      reading.value = false
    }
  }

  function isAgreed(entry: RemovedText): boolean {
    const loss = agreed.get(idOf(entry))
    return loss !== undefined && !removesAnything(beyond(entry.loss, loss))
  }

  function unasked(): Open | null {
    const keys = opts.writtenKeys()
    const texts = readAll().filter((entry) => keys.includes(fieldOf(entry)))
    const strays = sendable(keys).strays.filter(({ kind }) => kind !== 'type')
    const cleaned = allCleaned().filter((entry) => keys.includes(fieldOf(entry)))
    return strays.length === 0 && texts.every(isAgreed) && cleaned.every((entry) => agreedCleaned.has(cleanedId(entry))) ? null : { texts, cleaned, strays }
  }

  function removalsOf({ texts, cleaned, strays }: Open): Removal[] {
    const values = toRaw(opts.values)
    const place = (pointer: string): string => placeName(pointer, values, opts.schema(), opts.lang(), t)
    const placed = [
      ...[...texts, ...cleanedPlaces(cleaned)].map(({ pointer, loss, keepsWords }) => ({
        pointer,
        place: place(pointer),
        items: removedItems(t, loss),
        ...(loss.anchors ? { effect: t('ask.removal.anchors') } : {}),
        keepsWords: keepsWords && loss.pictures.length === 0 && loss.cleaned.every(({ kind }) => kind !== 'embed' && kind !== 'cut'),
      })),
      ...strayPlaces(t, opts.lang(), strays, values, opts.schema(), titleOf).map(({ holder, place, items }) => ({ pointer: holder, place, items })),
    ]
    return joinedRows(t, opts.lang(), inFormOrder(placed, ({ pointer }) => pointer, values, opts.schema(), opts.lang(), t))
  }

  const refusedGone = shallowRef<ReadonlySet<string>>(new Set())
  const stopForgetRefused = watch(opts.baseline, () => { refusedGone.value = new Set() })
  onScopeDispose(stopForgetRefused)

  return {
    /** The blocks of a gone type for which a save was refused. */
    refusedGone,
    /** Called by every save: notes the blocks of a gone type it would send, for which it is refused. */
    markGone(): void {
      const sent = opts.writtenKeys().includes(opts.blocksField.value)
      refusedGone.value = new Set(sent ? strays.value.flatMap(({ kind, block }) => (kind === 'type' && block !== null ? [block] : [])) : [])
    },
    /** What the form holds and has no field for, whether or not the next save sends it. */
    strays,
    /** The name of a file among them, once it is read. */
    titleOf,
    /** The names of the blocks the next save sends although their type is gone, for which the server refuses it. */
    goneBlocks,
    /** The fields whose stored text holds something no text may hold, which a save takes out, whether or not the next one sends them and also once the text was changed. */
    cleaned,
    /** Whether the question is held back until the versions are read. */
    reading: readonly(reading),
    /** What a save takes from the stored text that `value` replaces in the field `name` of `block`; undefined when that is nothing. */
    removedFrom(block: string | null, name: string, value: string): RemovedText | undefined {
      return removed.value.find((entry) => entry.block === block && entry.name === name && entry.after === value)
    },
    /** Asks once before a save, or the publishing it is part of, takes stored content out; false when the person wants to keep it. */
    async confirmRemoval(publishing: boolean): Promise<boolean> {
      for (let open = unasked(); open !== null; open = unasked()) {
        const removals = removalsOf(open)
        const before = await leftOf(open, publishing)
        const texts = open.strays.length > 0 ? undefined : new Set([...open.texts, ...open.cleaned].map(({ pointer }) => pointer)).size
        if (!opts.open() || !await opts.ask(removalQuestion(t, removals, before, { publishing, causes: causesOf(open, opts.lang()), texts }))) return false
        for (const entry of open.texts) agreed.set(idOf(entry), entry.loss)
        for (const entry of open.cleaned) agreedCleaned.add(cleanedId(entry))
        if (open.strays.length > 0 && valuesEqual(unasked()?.strays, open.strays)) opts.takeOut(sendable(opts.writtenKeys()).values)
      }
      return true
    },
    /** Called after a save went through: what it removed is no longer stored, and the same content stored again is asked for anew. */
    forgetAgreed(): void {
      agreed.clear()
      agreedCleaned.clear()
    },
  }
}
