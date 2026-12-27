import type { SaveButtonState } from './save-button-state'
import type { EmptyTranslation } from './field-source'
import type { FailedBlockText } from './render-failure'
import type { ComputedRef, InjectionKey, Ref } from 'vue'
import type { FieldDef, LayoutNode, SerializedField } from '#kestrel-admin/types/kestrel'
import type { BlockErrors } from '../composables/useEditFormValidation'
import type { RowErrorMap } from './row-errors'
import type { StartPage } from './edit-form'
import type { GapSchema } from './gap-places'
import type { KeptReason } from './block-merge'
import type { DisplayText } from './display-text'
import type { KeptInputs } from './kept-inputs'
import type { FieldUploads } from '../composables/useFieldUploads'
import type { CleanedPlace } from './richtext/cleaned-texts'
import type { RemovedText } from './richtext/removed-texts'
import type { StrayValue } from './stray-values'
import type { ValuePath } from '#kestrel-core/held-references'

/** A request to show a block: in its fields on a phone, or in the structure; `n` tells repeated requests for one block apart. */
export interface BlockReveal {
  id: string
  n: number
  inStructure: boolean
}

export interface PageFieldsBindings {
  translatable?: boolean
  collection: string
  id: string
  mode: 'single' | 'multi'
  locale: string
  fields: Record<string, FieldDef>

  fieldLayout?: LayoutNode[]
  seoLocalized?: boolean
  values: Record<string, unknown>
  errors: Record<string, string>
  /** The required fields that are stored empty and may stay so in a save that does not go live, by key, with the text that says so. */
  gaps?: Record<string, string>
  rowErrors?: Record<string, RowErrorMap>
  rowGaps?: Record<string, RowErrorMap>
  disabled?: boolean

  stored?: Record<string, boolean>
  /** The locales whose translation is older than the primary language. */
  stale?: Record<string, boolean>
}

/** The stored document of the primary language that a translation is written against. */
export interface TranslationSourceView {
  /** The language the document is read in. */
  locale: string
  /** The document as the read route answers it. */
  doc: Record<string, unknown>
}

export interface EditorFormContext {
  /** The form's values as a read-only view; every write goes through `setField`. */
  values: Record<string, unknown>
  /** Changes on every write to `values`; a cheap stand-in for a deep watch over them. */
  valuesRevision: Readonly<Ref<number>>
  /** Counts the undo and redo steps taken. */
  restores?: Readonly<Ref<number>>
  errors: Record<string, string>
  /** The server's code for a field error that carries one, by field key; absent for an error the admin worded itself. */
  errorReasons: Record<string, string>

  blockErrors: Ref<BlockErrors>
  /** The required places a saved draft still leaves empty in its blocks. */
  blockGaps?: Readonly<Ref<BlockErrors>>

  following: Record<string, boolean>
  formError: Ref<DisplayText>

  setField: (name: string, value: unknown, coalesceAs?: string) => void
  /** What an empty field of the open translation is saved as. */
  emptyTranslation?: EmptyTranslation
  /** Runs `write` as an undo step of its own, apart from the typing before and after it. */
  ownStep?: (write: () => void) => void

  fields: Ref<Record<string, SerializedField>>
  locale: Ref<string>
  /** The address of this record in the language `locale`. */
  localeHref?: (locale: string) => string
  saving: Ref<boolean>
  /** Counts the times the form took a stored state as its new baseline: a load, a save, a restore. */
  baselineGeneration: Ref<number>
  /** What the form's save button shows, for editors that repeat it elsewhere; `formId` is the form it submits. */
  saveState?: ComputedRef<{
    state: SaveButtonState
    off: boolean
    behind: boolean
    savedAt: number | null
    formId: string
    label?: string
    name?: string
  }>
  /** Registers what has to give way when a save is refused, so that the reason and the field are to be seen; the return value withdraws it. */
  onRefusedSave?: (leave: () => Promise<void>) => () => void
  /** Whether the signed-in role may change the record; the editor bodies stay read-only without it. */
  canWrite: Ref<boolean>
  mode: Ref<'multi' | 'single'>
  translatable: Ref<boolean>

  blocksField: ComputedRef<string>
  /** The keys of the fields the next write carries. */
  writtenKeys?: ComputedRef<readonly string[]>
  /** Whether the next write takes `id` in the field `name` although nothing has that id: the written entry holds it there already, or the write goes into the working copy. */
  keepsMissing?: (name: string, id: string) => boolean
  /** The stored values the form has no field for any more. */
  strays?: ComputedRef<readonly StrayValue[]>
  /** The stored values without a field the form does not hold any more, `stored` the entry they are in, and whether an undo brings some back. */
  missing?: {
    parts: ComputedRef<readonly StrayValue[]>
    stored: Readonly<Ref<Record<string, unknown>>>
    undoable: ComputedRef<boolean>
  }
  /** What the person calls a file or entry among `strays`, or that it was not found; undefined while neither is known. */
  strayTitle?: (id: string) => string | undefined
  /** The file name or title alone behind a stored id of {@link strays}, to copy. */
  strayCopyName?: (id: string) => string | undefined
  /** The blocks of a gone type for which a save was refused. */
  refusedGone?: Readonly<Ref<ReadonlySet<string>>>
  /** Takes one of `strays` out of the form as an undo step of its own. */
  removeStray?: (stray: StrayValue) => void
  /** The stored texts the server stores without some of their parts the next time. */
  cleaned?: ComputedRef<readonly CleanedPlace[]>
  /** The collection's start page, `undefined` for one without. */
  startPage?: Readonly<Ref<StartPage | undefined>>
  /** Whether the entry is new and nothing has been entered yet. */
  pristine?: Readonly<Ref<boolean>>
  /** The definitions the names and the order of the places of the form come from. */
  placeSchema?: () => GapSchema

  renderable: ComputedRef<Record<string, FieldDef>>
  undo: () => void
  redo: () => void

  pageFieldsBindings: ComputedRef<PageFieldsBindings>
  pageFieldsHandlers: Record<string, (...args: never[]) => void>

  /** `fn` leads to the first field or block with an error; `moves` says whether calling it now would change what is shown. */
  registerRevealError: (fn: () => void, moves: () => boolean) => void

  /** Reports that the field instance `token` holds input it cannot turn into a value (`invalid`), or no longer does; a save is refused while any instance of a key does. `label` names the field in the note of a block; `message` replaces the default text about unreadable input; `place` is the path of a field the notice of a refused save leads to. */
  markInvalid: (key: string, token: symbol, invalid: boolean, label?: string, message?: string, place?: string) => void
  /** The blocks holding more entries in a field than it allows, by id, with the text for each such field. */
  limitBlocks?: Ref<ReadonlyMap<string, readonly string[]>>
  /** The block the editor asked to show. */
  blockReveal?: Ref<BlockReveal | null>
  /** Brings the fields of the block `id` on screen; `''` brings the page's own fields. */
  revealBlock?: (id: string) => void
  /** The blocks the last render of the page failed on, by id, with the cause and what repairs it. */
  failedBlocks?: Ref<ReadonlyMap<string, FailedBlockText>>
  /** How many parts of the page the last render failed on without the server naming them. */
  unmarkedFailures?: Ref<number>
  /** Reads the delivery status until a render started again by hand has ended. */
  followRetry?: () => void
  /** What a save takes from the stored text that `value` replaces in the field `name` of the block `block`, `null` for one of the entry; undefined when that is nothing. */
  removedFrom?: (block: string | null, name: string, value: string) => RemovedText | undefined
  /** Called for every block added to the form with the id of the one it was copied from, null for one that is new. */
  blockAdded?: (id: string, copiedFrom: string | null) => void
  /** Holds that input while its field is off the screen. */
  kept?: KeptInputs
  /** The uploads into media fields, which go on while their field is off the screen. */
  uploads?: FieldUploads
  /** The primary-language document of the record while a translation is open, else `null`. */
  translationSource?: ComputedRef<TranslationSourceView | null>
  /** Writes the source's value of the field `name` into the form, as an edit that can be undone. */
  copyFromSource?: (name: string) => void
  /** The blocks a save conflict kept although one version deleted them, by id, with the reason each stays, until the next save. */
  keptBlocks?: Ref<ReadonlyMap<string, KeptReason>>
}

/** The address of a record in the language `locale`. */
export const recordAddress = (collection: string, id: string, mode: 'single' | 'multi', locale: string): string =>
  `/admin/${collection}${mode === 'single' ? '' : `/${id}`}?locale=${encodeURIComponent(locale)}`

/** Starts the scope of the fields of a block, followed by the block's id. */
export const BLOCK_SCOPE_PREFIX = 'blocks:'

/** The key under which a field below a repeater or a block reports `markInvalid`, in place of its own key. */
export const fieldScopeKey = Symbol('kestrel.fieldScope') as InjectionKey<string>

/** The way from the block or the entry down to the row or the list around a field, for what stands in it. */
export const fieldPlaceKey = Symbol('kestrel.fieldPlace') as InjectionKey<() => ValuePath>

/** How a container around fields learns that one of them holds input the model cannot carry, or no longer does; `token` tells the fields apart. */
export const heldRowKey = Symbol('kestrel.heldRow') as InjectionKey<(token: symbol, held: boolean) => void>

export const editorFormContextKey = Symbol('kestrel.editorForm') as InjectionKey<EditorFormContext>

export function useEditorFormContext(): EditorFormContext {
  const ctx = inject(editorFormContextKey)
  if (!ctx) throw new Error('[kestrel] editor body used outside CollectionEditor (no editor form context)')
  return ctx
}
