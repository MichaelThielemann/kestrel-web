import type { ApiError } from '#kestrel-core/app/utils/api-error'
import type { FieldUploads } from '../composables/useFieldUploads'
import type { DeliveryWait } from '../composables/useEditFormDelivery'
import type { EditedDelivery } from './kept-address'
import type { SaveRefusal } from './workflow-transitions'
import type { SavedCorrections } from '../actions/types'
import type { Document, EventRelayStatus } from '#kestrel-admin/types/api'
import type { Workflow } from '#kestrel-admin/types/kestrel'
import type { WorkingCopyState } from '../utils/working-copy'

/** What became of a save: `refused` with the reason shown, or `declined` by the person in the question before it. */
export type SaveAnswer = 'saved' | 'declined' | 'refused'

export interface EditorExpose {
  dirty: boolean
  /** Whether dropping the form loses changes or input that no save writes. Not reactive: ask when dropping. */
  hasUnsavedInput: () => boolean
  /** What the question before leaving says where input that no save writes would be lost. */
  leaveText: () => string | undefined

  canSave: boolean

  canWrite: boolean

  saving: boolean
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void

  workflow: Workflow | undefined

  status: string

  savedStatus: string

  /** The saved record in the editor's form: what `values` is compared with to tell what is unsaved. */
  savedValues: Record<string, unknown>

  /** What the last save corrected, until the next one or until it is dismissed. */
  corrected: SavedCorrections | null

  setStatus: (next: string) => Promise<void>

  /** Saves the form and tells whether it was stored; a form that cannot be saved or fails validation answers `false` with the reason shown. */
  save: () => Promise<boolean>

  /** Saves the form before a workflow step, one that publishes it when `publishing`. */
  saveBeforeStep: (publishing: boolean) => Promise<SaveAnswer>

  recordTitle: string

  missingTranslation: boolean

  primaryTitle: string

  primaryLocale: string

  locale: string

  translations: Record<string, boolean>

  /** Per language whether something is stored in it; empty while the translation state is not known. */
  stored: Record<string, boolean>

  deliveryEnabled: boolean

  hasDelivery: boolean

  delivery: EditedDelivery[] | null

  deliveryLoading: boolean

  /** Why the last read of the delivery status failed; `null` once it was answered. */
  deliveryFailure: ApiError | null

  /** The page's public path when a stored redirect rule sends it elsewhere, else null. */
  redirected: string | null

  /** Whether the queue still owes the page's own delivery (`pending`, `overdue` once it took longer than expected, or `retrying` after a failed render), so the editor does not show it as live. */
  deliveryWait: DeliveryWait

  slug: string

  /** The editor's values as a read-only view. */
  values: Record<string, unknown>

  fieldKeys: string[]

  blocksField: string
  /** Selects a block in the structure and puts the focus on its row there. */
  showBlock: (id: string) => void
  /** The key of the first address field, if the record has one. */
  addressField: string | undefined
  /** Takes the editor to the place a JSON Pointer of the document names and puts the focus there. */
  showPlace: (pointer: string) => void
  /** Reads the delivery status until a render started again by hand has ended. */
  followRetry: () => void

  /** Reads the delivery status again, as the person asked after a failed read. */
  recheckDelivery: () => Promise<void>

  reload: () => Promise<void>

  /** Reads the delivery status before a write that changes what is live, as a save does. */
  snapshotDelivery: () => Promise<void>
  /** Follows the delivery of such a write, by the record it answered. */
  followDelivery: (record: (Document & { _events?: EventRelayStatus }) | null) => Promise<void>
  /** `reload` after a write that no save sent, such as restoring a version, following its delivery. */
  followReload: () => Promise<void>

  /** Reads the record again, keeping the fields the form holds unsaved. */
  sync: () => Promise<void>
  /** Runs `work`, holding the form's saves until it is done. */
  holdSaves: <T>(work: () => Promise<T>) => Promise<T>
  /** Opens a flow outside the editor that may replace its values; see `FieldUploads['replacing']`. */
  replacing?: FieldUploads['replacing']
  /** The uploads into the form's media fields that still run, and what says that a write left them out. */
  runningUploads?: FieldUploads['running']
  sayUploadsLeft?: FieldUploads['sayLeft']
  /** Whether a step into the status `next` takes a live entry offline where a working copy is kept. */
  leavesLive: (next: string) => boolean
  /** The version the entry is stored under now, read without touching the form; `null` when it cannot be read. */
  currentVersion: () => Promise<number | null>
  /** Why the last save was refused, closing the conflict it may have opened. */
  takeRefusal: () => SaveRefusal
  /** The status a status change of the editor's own is writing right now, where a working copy is kept; else `null`. */
  stepping: string | null
  /** The `updatedAt` of the entry itself, which differs from `expectedUpdatedAt` while the form shows a working copy; `null` when the account does not see it, absent for an entry not stored yet. */
  pageUpdatedAt: number | null | undefined
  /** The `updatedAt` of the record as last read or saved: the precondition every write of this record sends. `null` for a record not stored yet, or whose `updatedAt` the account does not see. */
  expectedUpdatedAt: number | null

  /** Reads the record again and loads it, or says it changed, when it was stored elsewhere since it was read. */
  checkFreshness: () => Promise<void>
  /** Counts the times the editor learned that the entry's workflow state changed elsewhere, so the status and transitions are read again. */
  workflowSync: number
  /** The record was deleted while it was edited and saving creates it again. */
  gone: boolean
  /** Nothing is stored yet of the entry in the edited language. */
  notStored?: boolean
  /** A newer version of the record was stored elsewhere than the one the form was read from, and the form does not show it. */
  behind?: boolean
  /** Whether the account may create the record again, by the collection's `create` or, for a single type, `set`. */
  canRecreate: boolean
  /** The working copy of the open entry: whether one exists, whether the entry is live, and what applying or discarding it may do. */
  workingCopy: WorkingCopyState
  /** Applies the working copy after saving what the form holds; the entry is read again afterwards. */
  applyWorkingCopy: () => Promise<void>
  /** Opens the confirmation that discards the working copy. */
  askDiscardWorkingCopy: () => void
  /** Puts the fields of a stored version into the form as edits; the status stays. */
  loadSnapshot: (snapshot: Record<string, unknown>) => void
  /** Whether a save of the form goes into the working copy rather than the entry. */
  writesWorkingCopy: boolean
  /** The id of the editor's form, which a submit button outside the form names in its `form` attribute. */
  formId?: string
}

/** What `KestrelSingletonActions` reads from an editor: its history, its save state and the form its save button submits. */
export type SingletonActionsEditor = Pick<
  EditorExpose,
  | 'dirty'
  | 'canSave'
  | 'canWrite'
  | 'saving'
  | 'canUndo'
  | 'canRedo'
  | 'undo'
  | 'redo'
  | 'workflow'
  | 'savedStatus'
  | 'gone'
  | 'canRecreate'
  | 'formId'
> &
  Partial<Pick<EditorExpose, 'expectedUpdatedAt' | 'behind' | 'notStored'>>

/** Whether `value` is an editor `KestrelSingletonActions` can act on, as a singleton editor exposes it once loaded. */
export function isSingletonActionsEditor(value: unknown): value is SingletonActionsEditor {
  return (
    typeof value === 'object' &&
    value !== null &&
    (!('formId' in value) || value.formId === undefined || typeof value.formId === 'string') &&
    'canSave' in value &&
    typeof value.canSave === 'boolean' &&
    'dirty' in value &&
    typeof value.dirty === 'boolean' &&
    'saving' in value &&
    typeof value.saving === 'boolean' &&
    'canWrite' in value &&
    typeof value.canWrite === 'boolean' &&
    'undo' in value &&
    typeof value.undo === 'function'
  )
}
