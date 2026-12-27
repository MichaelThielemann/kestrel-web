import type { Corrections } from '#kestrel-core/app/types/api'
import type { ServerPause } from '../utils/server-pause'
import type { UploadRef } from '../composables/useUploadOutcomes'
import type { OutcomeWords } from '../utils/api-failure'
import type { RefusedWrite } from '../utils/gap-notice'
import type { GapGroup, GapSchema, MarkedPlace } from '../utils/gap-places'
import type {
  ApiErrorDetails,
  Document,
  EventRelayStatus,
  DeleteRefusal,
  TranslationRefusal,
  ReferenceTo,
} from '#kestrel-admin/types/api'
import type { HttpMethod, Workflow } from '#kestrel-admin/types/kestrel'
import type { Feature } from '#kestrel/pipelines'
import type { BlockErrors } from '../composables/useEditFormValidation'
import type { ToastAction } from '../composables/useToast'
import type { ApiRoute, CapabilityResolver } from '../utils/capabilities'
import type { BlockRow } from '../utils/block-tree'
import type { DeleteCounts } from '../utils/delete-consent'
import type { DisplayText } from '../utils/display-text'
import type { RowErrorMap } from '../utils/row-errors'
import type { RebasePlan, SaveConflict, StoredRecord } from '../utils/save-conflict'
import type { Question } from '../composables/useConfirmQuestion'
import type { AgreedParts, DeletedParts } from '../utils/undeclared-consent'

/** The HTTP method of an `ApiRoute`, re-exported for code that builds routes for the action dependencies. @public */
export type { HttpMethod }

export interface ApiRequestOptions {
  body?: Record<string, unknown> | FormData
  query?: Record<string, unknown>
  /** A request no person asked for, such as a timer's poll: it carries `x-kestrel-background`, so it does not keep an idle session alive. */
  background?: boolean
  /** A request the page makes by itself while somebody types: it keeps the session alive, but does not open the dialog of another account again. */
  quiet?: boolean
  /** Lets the request outlive the page, for one sent while the tab closes; a 401 on it does not ask to sign in again. */
  keepalive?: boolean
  /** Ends the request after this many milliseconds without an answer. */
  timeout?: number
  /** Ends the request when aborted. */
  signal?: AbortSignal
  /** The request changes nothing on the server, so a missing answer leaves nothing unknown. */
  changesNothing?: boolean
  /** Reads the answer as a `Blob` instead of JSON, for a route that answers a file. */
  responseType?: 'blob'
}

export type ApiClient = <T>(route: ApiRoute, options?: ApiRequestOptions) => Promise<T>

export type Translate = (key: string, params?: Record<string, unknown>) => string

export interface ToastPort {
  success: (message: DisplayText, timeout?: number) => unknown
  /** `timeout` in milliseconds overrides how long the toast stays. */
  error: (message: DisplayText, timeout?: number) => unknown
  info: (message: DisplayText, timeout?: number) => unknown
  /** A refusal the editor can resolve; a port without it shows such a refusal as an error. */
  warning?: (message: DisplayText, timeout?: number) => unknown
  /** `warning` with one button that runs `action`; a port without it shows the warning without the button. */
  warningWithAction?: (message: DisplayText, action: ToastAction, timeout?: number) => unknown
  /** `error` with one button that runs `action`; a port without it shows the error without the button. */
  errorWithAction?: (message: DisplayText, action: ToastAction, timeout?: number) => unknown
  /** Takes down a toast by what `info` answered; a port without it leaves the toast to its timeout. */
  dismiss?: (id: number) => void
}

export type ConfirmPort = (question: Question) => Promise<boolean>

export type QueryValue = string | number | null | undefined | (string | number | null | undefined)[]

export type Destination = { kind: 'path'; to: string } | { kind: 'query'; query: Record<string, QueryValue> }

export type NavigatePort = (destination: Destination) => Promise<unknown>

export type RefreshPort = () => void | Promise<void>

export interface ActionDeps {
  api: ApiClient
  t: Translate
  toast: ToastPort
  capabilities: CapabilityResolver
  /** The admin language, read when a message is built so that an action started before a language switch writes in the new one. */
  lang?: () => string
  /** The name an editor reads for a collection. */
  collectionLabel?: (name: string) => string
  /** Whether the site has a feature, also one whose pipelines the caller may not reach. */
  hasFeature?: (feature: Feature) => boolean
  /** Whether static delivery goes on showing a moved page at its old address until it is delivered at the new one, as the served schema says. */
  keepsPreviousAddress?: () => boolean
}

export interface WithDeps {
  deps: ActionDeps
}

export interface BusyPort {
  setBusy: (on: boolean) => void
  busy: () => boolean
  /** `tone: 'warning'` marks a refusal the editor can resolve by changing the input, such as a taken name. */
  setError?: (message: DisplayText | null, tone?: 'warning') => void
  /** Marks the operation as refused because the session expired, see `guardAnySucceeded`. */
  setSessionExpired?: (on: boolean) => void
}

export interface EditFormPort {
  /** Opens a flow that may replace the values, from the read on; the returned function closes it. */
  replacing?: () => () => void
  /** The files still uploading when the write starts, which the stored record therefore lacks. */
  uploadsLeft?: () => readonly UploadRef[]
  sayUploadsLeft?: (how: { published: boolean; merged: boolean }) => void
  collection: string
  id: string
  mode: 'multi' | 'single'
  deliveryEnabled: boolean
  hasDelivery: boolean
  workflow: () => Workflow | undefined
  status: () => string
  saving: () => boolean
  blocksField: () => string
  fieldKeys: () => string[]
  /** The label of a field in the admin's language, to name it in a message. */
  fieldLabel?: (name: string) => string
  /** The locale being edited and the locales of the content, to tell a schema problem of this locale from one of another. */
  locales?: () => { locale: string; locales: readonly string[] }
  dirtyKeys: () => string[]
  bodyFor: (keys: string[]) => Record<string, unknown>
  /** The `updatedAt` of the entry itself, which differs from `expectedUpdatedAt` while the form shows a working copy. */
  pageUpdatedAt?: () => number | null
  /** Whether the account does not see the `updatedAt` a write names: that of the entry, or with `copy` that of what a save into the working copy replaces. */
  versionHidden?: (copy: boolean) => boolean
  /** The version of the working copy the form holds loaded, which a write of the entry names so that it takes the copy up. */
  copyUpdatedAt?: () => number | null
  /** Whether this write is a status change that takes the entry out of the live state. */
  leavingLive?: () => boolean
  /** Reads the entry's version anew for a write of the status alone, leaving the form as it is. */
  freshVersion?: () => Promise<void>
  /** Whether this status change writes the status alone, leaving the unsaved input out. */
  statusAlone?: () => boolean
  /** Whether this save goes into the entry's working copy, which takes every field but the status, rather than into the entry. */
  writesCopy?: () => boolean
  /** Set while a working copy is merged onto a changed page: the copy's own `updatedAt`, which the write is checked against while `expectedUpdatedAt` names the page merged against. */
  copyRebase?: () => { copyUpdatedAt: number } | null
  /** Called when a save was refused because the entry is live: the editor then switches to saving into a working copy and keeps what was typed. */
  liveRefused?: () => Promise<void>
  blocks: () => BlockRow[]
  /** The definitions the places of empty required fields are named from. */
  gapSchema?: () => GapSchema
  /** Whether the address field is empty and stands for the start page's own address. */
  namesStartPage?: () => boolean
  /** The places the form marks in its fields, rows and blocks, in the order it shows them. */
  markedPlaces?: () => MarkedPlace[]
  /** The fields that are not on screen and whose problems another notice above the form names, with the way out they have. */
  noticedFields?: () => readonly string[]
  /** Builds the notice just set again while it is shown and held input changes what it names. */
  followNotice?: (build: () => DisplayText) => void
  /** The values of the open form. */
  values?: () => Record<string, unknown>
  /** The empty required places for which the form refused this save, as JSON Pointers. */
  refusedGaps?: () => string[]
  formError: () => DisplayText
  /** The tone of the form notice; a port that leaves it out reads as `error`. */
  formErrorTone?: () => 'error' | 'warning'
  setField: (name: string, value: unknown) => void
  /** Writes a value the form sets on its own rather than the person editing, such as the status a status change sends or puts back: no undo entry, the form notice stays. */
  writeField?: (name: string, value: unknown) => void
  clearErrors: () => void
  /** `reason` is the code the server gave the field error, kept beside its text so the editor need not read the sentence. */
  setFieldError: (name: string, message: string, reason?: string) => void
  setRowErrors: (field: string, errors: RowErrorMap) => void
  setBlockErrors: (errors: BlockErrors) => void
  /**
   * `warning` marks an expected refusal, such as a save against a record changed meanwhile, rather than an error.
   * A failure the editor cannot fix carries its error id as a technical segment, offered to copy below the message.
   */
  setFormError: (message: DisplayText, tone?: 'error' | 'warning') => void
  /** Shows or hides the editor's notice that the session expired and the user should sign in again in another tab. */
  setSessionExpired: (on: boolean) => void
  /** Whether the editor stayed open with the expired-session notice: false once it was left for the sign-in page. */
  sessionExpired: () => boolean
  setSaving: (on: boolean) => void
  /**
   * Asks before the write takes stored content out, `publishing` when it goes live with it; false when the person editing
   * wants to keep it, else the parts without a field they agreed to lose, if there are any. `agreed` holds the ones of a
   * yes earlier in the same save, which is not asked for again.
   */
  confirmRemoval?: (publishing: boolean, agreed?: AgreedParts) => Promise<boolean | AgreedParts>
  /** How many stored parts a write of `body` may delete after `agreed`; undefined when it deletes others. */
  agreedNumber?: (agreed: AgreedParts, body: Readonly<Record<string, unknown>>) => number | undefined
  /** Asks before the write of `body` deletes `parts`, which the server counted, `again` after a yes to others; false when the person editing wants to keep them. */
  agreeToDelete?: (parts: DeletedParts, body: Readonly<Record<string, unknown>>, again: boolean) => Promise<boolean>
  validateAll: () => boolean
  validateBlocks: () => number
  /** Whether a working copy is being published, which the save before it is part of. */
  applyingCopy?: () => boolean
  /** The names of the blocks the write carries although their type is gone, for which the server refuses it. */
  goneBlocks?: () => readonly string[]
  /** Marks the blocks of `goneBlocks` as what a save was refused for. */
  markGoneBlocks?: () => void
  /** Whether the form marks a field, a repeater row, a block or a list above its maximum with the reason of the last refused save. */
  marksInput: () => boolean
  applySaved: (record: Document) => void
  /** Shows what the server corrected in a save, until the next one; a form that gives way to another page after it leaves this out. */
  sayCorrected?: (saved: SavedCorrections) => void
  loadDelivery: () => Promise<void>
  /** Reads the edited locale's delivery status right before a save, so that the follow of the save knows what changed. */
  snapshotDelivery: () => Promise<void>
  /**
   * Follows a delivery the queue owes: while `queued`, the editor shows it as waiting and reloads the status until
   * the edited locale's entry shows a version at least as new as `savedAt`, the `updatedAt` of the save, or differs
   * from the snapshot and is failed or draft. With `withdrawing`, only an entry that is not a draft in the snapshot
   * is followed, until it is one. `queued: false` ends the follow.
   */
  trackDelivery: (savedAt: number | null, queued: boolean, withdrawing?: boolean, ran?: boolean) => void
  /** Hands over the toast that announced a followed delivery, so the result takes it down before it shows its own. */
  noteDeliveryToast: (id: unknown) => void
  /** Whether the record had a public page before the write that is being followed. */
  wasOnline: () => boolean
  savedStatus?: () => string
  /** Keeps the notice just shown for empty required fields up to date; `others` are places of languages not on screen, `here` whether it names one of the language on screen. */
  holdGaps?: (write: RefusedWrite, others: GapGroup[], here: boolean) => void
  revealError: () => void
  /** The `updatedAt` of the record as last read or saved, sent with every write as `expectedUpdatedAt`; `null` for a record not stored yet, or whose `updatedAt` the account does not see. */
  expectedUpdatedAt: () => number | null
  /** Reads the record as stored now; `null` when it no longer exists or was never stored. */
  readStored: () => Promise<StoredRecord | null>
  /** Remembers what the form holds as sent by a write that got no answer. */
  noteUnanswered?: () => void
  /** How the form's own edits meet `stored`; `publishing` marks a write that puts the record live. */
  rebasePlan: (stored: StoredRecord, options?: { publishing?: boolean }) => RebasePlan
  /** Takes `stored` as the record the form was read from and puts the values of `keep` back into the form. */
  rebaseOnto: (stored: StoredRecord, keep: Record<string, unknown>) => void
  /** Hands a conflict the editor cannot resolve on its own to the person editing. */
  showConflict: (conflict: SaveConflict) => void
  /** The editor's header shows the saved state, so a plain save raises no toast of its own. */
  statusShown?: boolean
}

export interface ApiFailure {
  status: number
  code: string
  retryable: boolean
  message: string
  runId?: string
  /** The pipeline step that failed, as kestrel names it in the answer. */
  step?: string
  details?: ApiErrorDetails
  /** The `x-request-id` the request was sent with. */
  requestId?: string
  /** False when the request got no answer from kestrel or the host server. */
  reached?: boolean
  /** True for a request that changes something on the server. */
  write?: boolean
  /** The words for this write, should no answer to it have come. */
  outcome?: OutcomeWords
}

export interface ApiCall {
  route: ApiRoute
  body?: Record<string, unknown> | FormData
  query?: Record<string, unknown>
  /** What to say when a write gets no answer; `null` for a request that changes nothing. */
  outcome: OutcomeWords | null
  changesNothing?: boolean
}

export interface EachItemResult<T> {
  id: string
  ok: boolean
  value?: T
  status?: number
  code?: string
  retryable?: boolean
  message?: string
  runId?: string
  /** The pipeline step that refused the item, which names the field a problem path of `details` is about. */
  step?: string
  details?: ApiErrorDetails
  /** The `x-request-id` the request was sent with. */
  requestId?: string
  /** False when the request got no answer from kestrel or the host server. */
  reached?: boolean
  /** True for a request that changes something on the server. */
  write?: boolean
  /** The change is stored and what failed came after it; only a job of the server knows that. */
  written?: boolean
  /** Nobody knows whether the change is stored; only a job of the server that works on files says so. */
  unknown?: boolean
}

export interface EachReport<T> {
  results: EachItemResult<T>[]
  succeeded: number
  failed: number
  lastMessage: string | null
  firstFailure: EachItemResult<T> | null
  /** The run stopped early because its signal aborted. */
  cancelled?: boolean
  /** The items a run did not send because a failure ended it. */
  left?: readonly string[]
}

export interface PrecheckReport {
  byId: Map<string, ReferenceTo[]>
  /** What the server would refuse to delete, per id; an id is missing when the answer does not say. */
  refusals: Map<string, DeleteRefusal[]>
  /** The numbers the answer names per id. */
  counts: Map<string, DeleteCounts>
  checked: boolean
  verifiable: boolean
  /** The check stopped because the session expired. */
  sessionExpired?: boolean
  /** The server is not ready to say what refers to the entries; nothing may be deleted until it is. */
  pause?: ServerPause
  /** What removing the asked translation would be refused for; absent when the answer does not say. */
  translation?: TranslationRefusal[]
}

export interface SaveFailure {
  status: number
  code: string
  retryable: boolean
  message: string
  runId?: string
  step?: string
  details?: ApiErrorDetails
  /** The `x-request-id` the request was sent with. */
  requestId?: string
  /** False when the request got no answer from kestrel or the host server. */
  reached?: boolean
  /** True for a request that changes something on the server. */
  write?: boolean
}

export interface SaveOutcome {
  record: Document | null
  events: EventRelayStatus | null
  failure: SaveFailure | null
  failed: boolean
  /** The save met a record changed or deleted meanwhile and was handed to the person editing. */
  conflict?: SaveConflict['kind']
  /** The save was sent again on top of changes stored meanwhile, which it kept. */
  merged?: boolean
  /** The form notice already says what did not happen. */
  led?: true
  /** What the server corrected in the sent values; `record` no longer holds it. */
  corrected?: Corrections | null
  /** The person editing answered the question about stored content the write deletes with no, so nothing was written. */
  declined?: true
  /** The stored parts without a field a yes in this save covers. */
  agreed?: AgreedParts
  /** The body the save sent. */
  sent?: Record<string, unknown>
}

/** What the last save corrected: the notice for the form, and the places it was built from. */
export interface SavedCorrections {
  notice: DisplayText
  corrections: Corrections
  /** The corrected texts as they were sent, by the JSON Pointer of each. */
  given: Readonly<Record<string, string>>
}
