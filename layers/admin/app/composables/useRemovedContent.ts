import { computed, onScopeDispose, readonly, ref, shallowRef, toRaw, watch, type ComputedRef, type Ref } from 'vue'
import { undeclaredLossIn } from '#kestrel-core/undeclared'
import type { ConfirmPort, Translate } from '../actions/types'
import type { Question } from './useConfirmQuestion'
import { valuesEqual } from '../utils/edit-form'
import { inFormOrder, placeName, type GapSchema } from '../utils/gap-places'
import { humanizeFieldName } from '../utils/humanize'
import { lostRows, namedLoss, type NamedLoss } from '../utils/lost-parts'
import { deletionQuestion, removalQuestion, type Removal, type RemovalCause } from '../utils/questions'
import { joinedRows } from '../utils/removal-rows'
import { cleaningLoss } from '../utils/richtext/cleaned-content'
import { cleanedPlaces, cleanedTextsReader, type CleanedText } from '../utils/richtext/cleaned-texts'
import { beyond, inBoth, NO_LOSS, removesAnything } from '../utils/richtext/gone-content'
import { removedTextsReader, type BlockOrigins, type RemovedText } from '../utils/richtext/removed-texts'
import { removedItems } from '../utils/richtext/stored-note'
import type { RichtextLoss } from '../utils/richtext-loss'
import type { RowMemory } from '../utils/row-memory'
import {
  hasContent,
  sameStrays,
  showsContent,
  strayNamed,
  straysBeyond,
  straysIn,
  withoutStrays,
  type StraySchema,
  type StrayValue,
} from '../utils/stray-values'
import { strayIds } from '../utils/stray-note'
import type { AgreedParts, DeletedParts } from '../utils/undeclared-consent'
import { useStrayNames } from './useStrayNames'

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
  /** The stored values a save takes the place of that writes no working copy. */
  replaced: () => Readonly<Record<string, unknown>>
  /** Whether visitors see what the next save writes, `publishing` when it goes live with it. */
  online: (publishing: boolean) => boolean
  /** Whether the entry has versions the person can restore. */
  keepsVersions: () => boolean
  /** Whether the person can restore the fields `keys` as they are stored now after a write; null when that is not known. */
  canRestore: (keys: readonly string[], publishing: boolean) => Promise<boolean | null>
  /** Whether the person can undo a change of the form. */
  canUndo: () => boolean
}

const fieldOf = ({ pointer }: { pointer: string }): string => pointer.split('/')[1] ?? ''
const holds = (value: unknown, wanted: unknown): boolean =>
  valuesEqual(value, wanted) ||
  (typeof value === 'object' && value !== null && Object.values(value).some((entry) => holds(entry, wanted)))
const idOf = (entry: RemovedText): string => JSON.stringify([entry.place, entry.before])
const cleanedId = ({ block, pointer, text }: CleanedText): string =>
  JSON.stringify([block, pointer.slice(pointer.lastIndexOf('/')), text])

type Before = 'copy' | 'versions' | 'lost' | null
type Values = Readonly<Record<string, unknown>>

interface OpenTexts {
  texts: RemovedText[]
  cleaned: CleanedText[]
}

function causesOf({ texts, cleaned }: OpenTexts): RemovalCause[] {
  return [
    ...(texts.some(({ loss }) => removesAnything({ ...loss, cleaned: [] })) ? ['editor' as const] : []),
    ...(cleaned.length > 0 || texts.some(({ loss }) => loss.cleaned.length > 0) ? ['cleaned' as const] : []),
  ]
}

/** What the open form takes out of storage without the person editing having removed it, and the question before a save does so. */
export function useRemovedContent(opts: UseRemovedContentOptions) {
  const { t } = opts
  const agreed = new Map<string, RichtextLoss>()
  const agreedCleaned = new Set<string>()
  let nowPublishing = false
  const reading = ref(false)
  const readRemoved = removedTextsReader()
  const readCleaned = cleanedTextsReader()
  function readAll(): RemovedText[] {
    if (!opts.stored.value) return []
    const after = toRaw(opts.values)
    return readRemoved({
      before: toRaw(opts.baseline.value),
      after,
      keys: Object.keys(after),
      blocksField: opts.blocksField.value,
      schema: opts.schema(),
      rowMemory: opts.rowMemory,
      blockOrigins: opts.blockOrigins,
    })
  }
  const removed = computed(() => {
    void opts.valuesRevision.value
    return readAll()
  })

  const allCleaned = (): CleanedText[] =>
    opts.stored.value
      ? readCleaned({ ...opts.schema(), values: toRaw(opts.values), blocksField: opts.blocksField.value })
      : []
  const cleaned = computed(() => {
    void opts.valuesRevision.value
    const edited = removed.value
      .map((entry) => ({ ...entry, loss: inBoth(entry.loss, cleaningLoss(entry.before) ?? NO_LOSS) }))
      .filter(({ loss }) => removesAnything(loss))
    return cleanedPlaces([...allCleaned(), ...edited])
  })

  const sendable = (keys: readonly string[]) =>
    withoutStrays(toRaw(opts.values), keys, opts.blocksField.value, opts.schema())
  const partsIn = (values: Values, keys = Object.keys(values)): StrayValue[] =>
    straysIn(toRaw(values), keys, opts.blocksField.value, opts.schema())

  function lossOf(before: Values, after: Values): Pick<AgreedParts, 'stored' | 'unhidden'> {
    const stored = opts.stored.value ? straysBeyond(partsIn(before, Object.keys(after)), partsIn(after)) : []
    return {
      stored,
      unhidden:
        stored.length === 0
          ? 0
          : (undeclaredLossIn(toRaw(before), after, { ...opts.schema(), blocksField: opts.blocksField.value })
              ?.unhidden ?? 0),
    }
  }
  const covers = (agreed: AgreedParts, { stored, unhidden }: Pick<AgreedParts, 'stored' | 'unhidden'>): boolean =>
    sameStrays(agreed.stored, stored) && unhidden <= agreed.unhidden
  const strays = computed(() => {
    void opts.valuesRevision.value
    return sendable(Object.keys(toRaw(opts.values))).strays
  })

  const missing = computed(() => {
    void opts.valuesRevision.value
    return opts.stored.value ? straysBeyond(partsIn(opts.baseline.value).filter(hasContent), partsIn(opts.values)) : []
  })
  const goneForGood = shallowRef<readonly StrayValue[]>([])
  const stopNoting = watch(
    [missing, opts.canUndo],
    () => {
      if (!opts.canUndo()) goneForGood.value = missing.value
    },
    { flush: 'post', immediate: true },
  )
  onScopeDispose(stopNoting)
  const undoable = computed(() => straysBeyond(missing.value, goneForGood.value).length > 0)

  const { nameOf: titleOf, copyNameOf } = useStrayNames(() => strayIds([...strays.value, ...missing.value]))

  const goneBlocks = computed(() =>
    opts.writtenKeys().includes(opts.blocksField.value)
      ? strays.value.filter(({ kind }) => kind === 'type').map(({ name }) => humanizeFieldName(name))
      : [],
  )

  const inPublished = (
    published: Values,
    parts: readonly (readonly [{ pointer: string }, unknown])[],
  ): 'copy' | 'lost' => (parts.every(([entry, value]) => holds(published[fieldOf(entry)], value)) ? 'copy' : 'lost')

  async function textsLeftIn({ texts, cleaned }: OpenTexts, publishing: boolean): Promise<Before> {
    const published = publishing ? null : opts.published()
    if (published !== null)
      return inPublished(published, [
        ...texts.map((entry) => [entry, entry.before] as const),
        ...cleaned.map((entry) => [entry, entry.text] as const),
      ])
    if (cleaned.length > 0 || texts.some(({ before }) => cleaningLoss(before) !== null)) return 'lost'
    return versionOf([...new Set(texts.map(fieldOf))], publishing)
  }

  async function partsLeftIn(parts: readonly StrayValue[], publishing: boolean): Promise<Before> {
    const published = publishing ? null : opts.published()
    return published !== null
      ? inPublished(
          published,
          parts.map((part) => [part, part.value] as const),
        )
      : versionOf([...new Set(parts.map(fieldOf))], publishing)
  }

  async function versionOf(fields: readonly string[], publishing: boolean): Promise<'versions' | 'lost' | null> {
    reading.value = true
    try {
      const restorable = await opts.canRestore(fields, publishing)
      return restorable === null ? null : restorable ? 'versions' : 'lost'
    } finally {
      reading.value = false
    }
  }

  function isAgreed(entry: RemovedText): boolean {
    const loss = agreed.get(idOf(entry))
    return loss !== undefined && !removesAnything(beyond(entry.loss, loss))
  }

  function openTexts(): OpenTexts | null {
    const keys = opts.writtenKeys()
    const texts = readAll().filter((entry) => keys.includes(fieldOf(entry)))
    const cleaned = allCleaned().filter((entry) => keys.includes(fieldOf(entry)))
    return texts.every(isAgreed) && cleaned.every((entry) => agreedCleaned.has(cleanedId(entry)))
      ? null
      : { texts, cleaned }
  }

  function openParts(agreed: AgreedParts | undefined): AgreedParts | null {
    const next = sendable(opts.writtenKeys())
    const loss = lossOf(opts.published() === null ? opts.replaced() : opts.baseline.value, next.values)
    const unsaved = straysBeyond(
      next.strays.filter(({ kind }) => kind !== 'type'),
      loss.stored,
    )
    if (loss.stored.length + unsaved.length === 0) return null
    return agreed !== undefined && covers(agreed, loss) && straysBeyond(unsaved, agreed.unsaved).length === 0
      ? null
      : { ...loss, unsaved }
  }

  function textRows({ texts, cleaned }: OpenTexts): Removal[] {
    const values = toRaw(opts.values)
    const placed = [...texts, ...cleanedPlaces(cleaned)].map(({ pointer, loss, keepsWords }) => ({
      pointer,
      place: placeName(pointer, values, opts.schema(), opts.lang(), t),
      items: removedItems(t, loss),
      ...(loss.anchors ? { effect: t('ask.removal.anchors') } : {}),
      keepsWords:
        keepsWords &&
        loss.pictures.length === 0 &&
        loss.cleaned.every(({ kind }) => kind !== 'embed' && kind !== 'cut'),
    }))
    return joinedRows(
      t,
      opts.lang(),
      inFormOrder(placed, ({ pointer }) => pointer, values, opts.schema(), opts.lang(), t),
    )
  }

  function partsQuestion(
    { named: parts, more, unread }: NamedLoss,
    before: Values,
    about: { write: 'save' | 'publish'; online: boolean; left: Before; unhidden: number; again?: boolean },
  ): Question {
    const held = partsIn(opts.values)
    const inForm = straysBeyond(held, straysBeyond(held, parts))
    const gone = straysBeyond(parts, held)
    return deletionQuestion(t, opts.lang(), {
      write: about.write,
      online: about.online,
      before: about.left,
      total: parts.length + more,
      rows: lostRows(
        t,
        opts.lang(),
        [
          { parts: inForm, document: toRaw(opts.values) },
          { parts: gone, document: toRaw(before) },
        ],
        opts.schema(),
        titleOf,
      ),
      more,
      unhidden: about.unhidden,
      unread: unread.map((pointer) => placeName(pointer, toRaw(before), opts.schema(), opts.lang(), t)),
      again: about.again === true && unread.length === 0,
      keepsVersions: opts.keepsVersions(),
      ...(parts.some(showsContent)
        ? { fix: t(undoable.value && gone.some(showsContent) ? 'ask.removal.undo' : 'stray.fix') }
        : {}),
    })
  }

  const refusedGone = shallowRef<ReadonlySet<string>>(new Set())
  const stopForgetRefused = watch(opts.baseline, () => {
    refusedGone.value = new Set()
  })
  onScopeDispose(stopForgetRefused)

  function forget(): void {
    agreed.clear()
    agreedCleaned.clear()
  }

  async function kept(question: Question): Promise<boolean> {
    if (!opts.open()) return true
    if (await opts.ask(question)) return false
    forget()
    return true
  }

  async function textsAgreed(publishing: boolean): Promise<boolean> {
    for (let open = openTexts(); open !== null; open = openTexts()) {
      const before = await textsLeftIn(open, publishing)
      if (
        await kept(
          removalQuestion(t, textRows(open), before, {
            publishing,
            causes: causesOf(open),
            texts: new Set([...open.texts, ...open.cleaned].map(({ pointer }) => pointer)).size,
          }),
        )
      )
        return false
      for (const entry of open.texts) agreed.set(idOf(entry), entry.loss)
      for (const entry of open.cleaned) agreedCleaned.add(cleanedId(entry))
    }
    return true
  }

  async function agreeTo(
    parts: DeletedParts,
    known: readonly StrayValue[],
    before: Values,
    about: { write: 'save' | 'publish'; online: boolean; left: Before; again?: boolean },
  ): Promise<boolean> {
    const loss = namedLoss(parts, known, (place) =>
      strayNamed(toRaw(before), place, opts.blocksField.value, opts.schema()),
    )
    return !(await kept(partsQuestion(loss, before, { ...about, unhidden: parts.unhidden })))
  }

  return {
    /** The blocks of a gone type for which a save was refused. */
    refusedGone,
    /** Called by every save: notes the blocks of a gone type it would send, for which it is refused. */
    markGone(): void {
      const sent = opts.writtenKeys().includes(opts.blocksField.value)
      refusedGone.value = new Set(
        sent ? strays.value.flatMap(({ kind, block }) => (kind === 'type' && block !== null ? [block] : [])) : [],
      )
    },
    /** What the form holds and has no field for, whether or not the next save sends it. */
    strays,
    /** What is stored without a field and the form does not hold any more, however it went, which the next save of its fields deletes. */
    missing,
    /** Whether an undo brings some of `missing` back. */
    undoable,
    /** What the person calls a file or entry among them, or that it was not found, once that is read. */
    titleOf,
    /** The file name or the title alone of one of them, to copy. */
    copyNameOf,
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
    /**
     * Asks before a save, or the publishing it is part of, takes stored content out: first about what texts lose, then
     * about the parts without a field, unless `agreed` holds the same ones. False when the person wants to keep something,
     * else what they agreed to, or true where there was nothing without a field.
     */
    async confirmRemoval(publishing: boolean, agreed?: AgreedParts): Promise<boolean | AgreedParts> {
      nowPublishing = publishing
      for (let named = agreed; ;) {
        if (!(await textsAgreed(publishing))) return false
        const open = openParts(named)
        if (open === null) return named ?? true
        const parts = [...open.stored, ...open.unsaved]
        const before = opts.published() === null ? opts.replaced() : opts.baseline.value
        if (
          await kept(
            partsQuestion({ named: parts, more: 0, unread: [] }, before, {
              write: publishing ? 'publish' : 'save',
              online: opts.online(publishing),
              left: await partsLeftIn(parts, publishing),
              unhidden: open.unhidden,
              again: named !== undefined,
            }),
          )
        )
          return false
        named = open
      }
    },
    /** The number of stored parts a save of `body` may delete: those `agreed` names, when these are the ones it deletes. */
    agreedNumber(agreed: AgreedParts, body: Values): number | undefined {
      const loss = lossOf(opts.replaced(), body)
      return loss.stored.length > 0 && covers(agreed, loss) ? loss.stored.length : undefined
    },
    /** Asks before the save of `body` on its way deletes `parts`, which the server counted; `again` after a yes to others. */
    async agreeToDelete(parts: DeletedParts, body: Values, again: boolean): Promise<boolean> {
      const before = opts.replaced()
      const left = await versionOf(opts.writtenKeys(), nowPublishing)
      return agreeTo(parts, lossOf(before, body).stored, before, {
        write: nowPublishing ? 'publish' : 'save',
        online: opts.online(nowPublishing),
        left,
        again,
      })
    },
    /** Asks before the publishing of a working copy deletes `parts`, which the server counted; `again` after a yes to others. */
    agreeToPublish: (parts: DeletedParts, again: boolean): Promise<boolean> =>
      agreeTo(parts, lossOf(opts.replaced(), opts.baseline.value).stored, opts.replaced(), {
        write: 'publish',
        online: true,
        left: null,
        again,
      }),
    /** `agreedNumber` for the publishing of the working copy a save has just written. */
    agreedToPublish(agreed: AgreedParts): number | undefined {
      const loss = lossOf(opts.replaced(), opts.baseline.value)
      return loss.stored.length > 0 && covers(agreed, loss) ? loss.stored.length : undefined
    },
    /** Called after a save went through: what it removed is no longer stored, and the same content stored again is asked for anew. */
    forgetAgreed: forget,
  }
}
